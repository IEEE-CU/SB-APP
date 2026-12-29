// The unit task system end to end: what one person does, what the next one sees.
import { test, expect, type Browser, type Page } from "@playwright/test";
import {
  api,
  disposableAdmin,
  disposableMember,
  fixtureToken,
  OLD_PASSWORD,
  signIn,
  target,
} from "./support";

test.describe.configure({ mode: "serial" });

const unitA = () => target.ready.fixtures.societies.A.id as string;
const stamp = (label: string) => `${label}-${Date.now() % 1000000}`;

const today = () => {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

async function open(browser: Browser, email: string) {
  const context = await browser.newContext();
  const page = await context.newPage();
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("response", (r) => {
    if (r.status() >= 500) errors.push(`${r.status()} ${r.url()}`);
  });
  await signIn(page, email, OLD_PASSWORD);
  return { context, page, errors };
}

async function createTask(token: string, body: Record<string, unknown>) {
  const res = await api("POST", "/tasks", token, {
    societyId: unitA(),
    isPrivate: false,
    ...body,
  });
  expect(res.status, res.text).toBe(201);
  return res.json.data as { id: string; title: string };
}

const panelOf = (page: Page) => page.getByRole("dialog", { name: "Task" });

test("a task is assigned, worked on in the panel, and followed up by the assignee", async ({
  browser,
}) => {
  const lead = await disposableAdmin("task-lead");
  const worker = await disposableMember("task-worker");
  const title = stamp("Poster");

  const a = await open(browser, lead.email);
  await a.page.goto(`/tasks?unit=${unitA()}`);
  await a.page.getByRole("button", { name: "New task" }).click();
  await a.page.getByLabel("Title *").fill(title);
  await a.page.getByLabel("Add to assignees").selectOption(worker.id);
  await a.page.getByRole("button", { name: "Create task" }).click();

  await a.page.getByRole("button", { name: title, exact: true }).click();
  const panel = panelOf(a.page);

  await panel.getByLabel("New checklist item").fill("Draft the text");
  await panel.getByLabel("New checklist item").press("Enter");
  await panel.getByRole("checkbox", { name: "Draft the text" }).click();
  await expect(panel.getByText("Checklist 1/1")).toBeVisible();

  await panel.getByLabel("New subtask").fill("Print it");
  await panel.getByLabel("New subtask").press("Enter");
  await expect(panel.getByRole("button", { name: "Print it" })).toBeVisible();

  await panel.getByLabel("Attach a file").setInputFiles({
    name: "brief.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("poster brief"),
  });
  const downloading = a.page.waitForEvent("download");
  await panel.getByRole("button", { name: "brief.txt", exact: true }).click();
  expect((await downloading).suggestedFilename()).toBe("brief.txt");

  await panel.getByLabel("Mention someone").selectOption("Browser task-worker");
  await panel.getByLabel("Write a comment").press("End");
  await panel.getByLabel("Write a comment").pressSequentially("please start");
  await panel.getByRole("button", { name: "Comment", exact: true }).click();
  await expect(
    panel.getByText("@Browser task-worker please start"),
  ).toBeVisible();

  // Text edits wait for Save, and survive a reload.
  await panel.getByLabel("Title").fill(`${title} v2`);
  await panel.getByRole("button", { name: "Save changes" }).click();
  await expect(
    panel.getByRole("button", { name: "Save changes" }),
  ).toBeHidden();
  await a.page.reload();
  await expect(panelOf(a.page).getByLabel("Title")).toHaveValue(`${title} v2`);

  // The assignee finds it in My Work, can move it on, but cannot delete or retitle it.
  const b = await open(browser, worker.email);
  await b.page.goto("/my-work");
  await b.page
    .getByRole("button", { name: `${title} v2`, exact: true })
    .click();
  const theirs = panelOf(b.page);
  await expect(
    theirs.getByRole("button", { name: "brief.txt", exact: true }),
  ).toBeVisible();
  await expect(theirs.getByRole("button", { name: "Delete task" })).toHaveCount(
    0,
  );
  await expect(theirs.getByLabel("Title")).toHaveCount(0);
  await theirs
    .getByLabel("Status", { exact: true })
    .selectOption({ label: "Done" });
  await expect(theirs.getByText(/History \(\d+\)/)).toBeVisible();
  await b.page.keyboard.press("Escape");
  await expect(
    b.page.getByRole("button", { name: `${title} v2`, exact: true }),
  ).toHaveCount(0); // finished work leaves My Work

  // The creator deletes it; it is gone from the list and the address.
  await a.page.reload();
  await panelOf(a.page).getByRole("button", { name: "Delete task" }).click();
  await a.page.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(a.page.getByText("Task deleted")).toBeVisible();
  await expect(a.page).not.toHaveURL(/task=/);
  await expect(
    a.page.getByRole("button", { name: `${title} v2`, exact: true }),
  ).toHaveCount(0);

  expect(a.errors).toEqual([]);
  expect(b.errors).toEqual([]);
  await a.context.close();
  await b.context.close();
});

test("list, board and calendar show the same task and a move on the board persists", async ({
  browser,
}) => {
  const lead = await disposableAdmin("task-views");
  const title = stamp("Views");
  const task = await createTask(lead.token, { title, dueDate: today() });
  const a = await open(browser, lead.email);

  await a.page.goto(`/tasks?unit=${unitA()}&view=board`);
  const card = (column: string) =>
    a.page
      .getByRole("region", { name: column, exact: true })
      .getByRole("button", { name: title, exact: true });
  await expect(card("To do")).toBeVisible();
  await a.page
    .getByLabel(`Status of ${title}`)
    .selectOption({ label: "In progress" });
  await expect(card("In progress")).toBeVisible();

  // dragging the card does the same
  await card("In progress")
    .locator("xpath=ancestor::li")
    .dragTo(a.page.getByRole("region", { name: "In review", exact: true }));
  await expect(card("In review")).toBeVisible();
  await a.page.reload();
  await expect(card("In review")).toBeVisible();

  await a.page.getByRole("button", { name: "calendar", exact: true }).click();
  await expect(
    a.page
      .locator(`[data-day="${today()}"]`)
      .getByRole("button", { name: title }),
  ).toBeVisible();

  await a.page.getByRole("button", { name: "list", exact: true }).click();
  await a.page.getByLabel("Search tasks").fill("no such task anywhere");
  await expect(a.page.getByText("No matching tasks")).toBeVisible();
  await a.page.getByLabel("Search tasks").fill(title);
  await expect(
    a.page.getByRole("button", { name: title, exact: true }),
  ).toBeVisible();

  // old board addresses still arrive somewhere useful
  await a.page.goto("/boards/anything");
  await expect(a.page).toHaveURL(/\/tasks\?view=board$/);

  expect(a.errors).toEqual([]);
  await a.context.close();
  await api("DELETE", `/tasks/${task.id}`, lead.token);
});

test("a private task is the owner's alone, and an outsider gets no unit task", async ({
  browser,
}) => {
  const owner = await disposableMember("task-private");
  const lead = await disposableAdmin("task-other");
  const title = stamp("Secret");

  const a = await open(browser, owner.email);
  await a.page.goto("/my-work");
  await a.page.getByLabel("New private task").fill(title);
  await a.page.getByRole("button", { name: "Add", exact: true }).click();
  const row = a.page.getByRole("button", { name: title, exact: true });
  await expect(row).toBeVisible();
  await row.click();
  await expect(a.page).toHaveURL(/task=/);
  const id = new URL(a.page.url()).searchParams.get("task")!;

  const b = await open(browser, lead.email);
  await b.page.goto(`/tasks?task=${id}`);
  await expect(panelOf(b.page).or(b.page.getByRole("dialog"))).toContainText(
    /Task not found|don't have access/,
  );
  await expect(b.page.getByText(title)).toHaveCount(0);

  const outsider = await disposableMember(
    "task-outsider",
    target.ready.fixtures.societies.B.id,
  );
  const shared = await createTask(await fixtureToken("admin"), {
    title: stamp("Internal"),
  });
  const c = await open(browser, outsider.email);
  await c.page.goto(`/tasks?task=${shared.id}`);
  await expect(c.page.getByRole("dialog")).toContainText(
    /Task not found|don't have access/,
  );

  expect(a.errors.concat(b.errors, c.errors)).toEqual([]);
  await Promise.all([a.context.close(), b.context.close(), c.context.close()]);
});

test("lists and statuses can be set up, and the pages fit a phone", async ({
  browser,
}) => {
  const lead = await disposableAdmin("task-setup");
  const list = stamp("Fest");
  const a = await open(browser, lead.email);

  await a.page.goto(`/tasks?unit=${unitA()}`);
  await a.page
    .getByRole("button", { name: "Lists, statuses and repeats" })
    .click();
  const setup = a.page.getByRole("dialog");
  await setup.getByLabel("New list name").fill(list);
  await setup.getByLabel("New list name").press("Enter");
  await expect(setup.getByLabel(`Name of list ${list}`)).toBeVisible();
  await setup.getByLabel(`Name of list ${list}`).fill(`${list} 2`);
  await setup.getByLabel(`Name of list ${list}`).blur();
  await expect(setup.getByLabel(`Name of list ${list} 2`)).toBeVisible();
  await a.page.keyboard.press("Escape");

  await a.page.getByRole("button", { name: "New task" }).click();
  await a.page.getByLabel("Title *").fill(`${list} booth`);
  await a.page
    .getByRole("dialog")
    .getByLabel("List")
    .selectOption({ label: `${list} 2` });
  await a.page.getByRole("button", { name: "Create task" }).click();
  await expect(a.page.getByRole("region", { name: `${list} 2` })).toContainText(
    `${list} booth`,
  );

  await a.page.setViewportSize({ width: 390, height: 800 });
  for (const path of [
    `/tasks?unit=${unitA()}`,
    `/tasks?unit=${unitA()}&view=board`,
    `/tasks?unit=${unitA()}&view=calendar`,
    "/my-work",
  ]) {
    await a.page.goto(path);
    await a.page.waitForLoadState("networkidle");
    const overflow = await a.page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow, `${path} scrolls sideways`).toBeLessThanOrEqual(0);
  }

  expect(a.errors).toEqual([]);
  await a.context.close();
});

test("another unit's project says so instead of failing", async ({
  browser,
}) => {
  const member = await disposableMember("project-outsider");
  const created = await api("POST", "/projects", await fixtureToken("admin"), {
    societyId: target.ready.fixtures.societies.B.id,
    title: stamp("Theirs"),
    description: "Not for unit A",
    amountSanctioned: 1000,
    sanctioningBody: "IEEE",
    category: "TECHNICAL_PROJECT",
    startDate: today(),
  });
  expect(created.status, created.text).toBe(201);

  const a = await open(browser, member.email);
  await a.page.goto(`/projects/${created.json.data.id}`);
  await expect(
    a.page.getByText(/don't have access|not found/i).first(),
  ).toBeVisible();
  await expect(a.page.getByText("Something went wrong")).toHaveCount(0);
  await a.context.close();
});
