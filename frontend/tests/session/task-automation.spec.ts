// Templates, monthly repeats, the report task after an event, and tab titles.
import { test, expect, type Page } from "@playwright/test";
import { api, disposableAdmin, OLD_PASSWORD, signIn, target } from "./support";

test.describe.configure({ mode: "serial" });

const unitA = () => target.ready.fixtures.societies.A.id as string;
const stamp = (label: string) => `${label}-${Date.now() % 1000000}`;
const APP = "IEEE Campus Community Hub";

const day = (offset = 0) => {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

async function start(page: Page, label: string) {
  const lead = await disposableAdmin(label);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("response", (r) => {
    if (r.status() >= 500) errors.push(`${r.status()} ${r.url()}`);
  });
  await signIn(page, lead.email, OLD_PASSWORD);
  return { lead, errors };
}

const fits = (page: Page) =>
  page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth <= 0,
  );

test("a template creates the steps, and repeats can be managed", async ({
  page,
}) => {
  const { errors } = await start(page, "automation-setup");
  const talk = stamp("Edge AI");

  await page.goto(`/tasks?unit=${unitA()}`);
  await expect(page).toHaveTitle(`Tasks · ${APP}`);
  await page.getByRole("button", { name: "From template" }).click();
  const modal = page.getByRole("dialog", { name: "New from template" });
  await modal.getByLabel("Template").selectOption("technical-talk");
  await modal.getByLabel("Talk title *").fill(talk);
  await modal.getByLabel("Date of the talk *").click();
  // the next month is always in the future
  await page.getByRole("button", { name: "Next month" }).click();
  await page.getByRole("button", { name: /(^15 \w|\w 15, )/ }).click();
  await modal.getByRole("button", { name: "Create tasks" }).click();

  const panel = page.getByRole("dialog", { name: "Task" });
  await expect(panel.getByLabel("Title")).toHaveValue(
    `Technical talk: ${talk}`,
  );
  await expect(
    panel.getByRole("button", { name: "Confirm the speaker" }),
  ).toBeVisible();
  await page.keyboard.press("Escape");

  const repeat = stamp("Minutes");
  await page
    .getByRole("button", { name: "Lists, statuses and repeats" })
    .click();
  const setup = page.getByRole("dialog");
  await setup.getByLabel("New repeat name").fill(repeat);
  await setup.getByLabel("Due day of the new repeat").fill("40");
  await setup.getByRole("button", { name: "Add repeat" }).click();
  await expect(page.getByText("Choose a day from 1 to 28")).toBeVisible();
  await setup.getByLabel("Due day of the new repeat").fill("12");
  await setup.getByRole("button", { name: "Add repeat" }).click();
  const due = setup.getByLabel(`Due day of ${repeat}`);
  await expect(due).toHaveValue("12");
  await due.fill("20");
  await due.blur();
  await expect(due).toHaveValue("20");
  await setup.getByRole("checkbox", { name: repeat }).click();
  await expect(setup.getByRole("checkbox", { name: repeat })).not.toBeChecked();

  await page.setViewportSize({ width: 390, height: 800 });
  expect(await fits(page), "setup fits a phone").toBe(true);

  await setup.getByRole("button", { name: `Delete repeat ${repeat}` }).click();
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(setup.getByLabel(`Due day of ${repeat}`)).toHaveCount(0);

  expect(errors).toEqual([]);
});

test("marking an event completed creates the report task", async ({ page }) => {
  const { lead, errors } = await start(page, "automation-event");
  const title = stamp("Workshop");
  const res = await api("POST", "/events", lead.token, {
    title,
    societyId: unitA(),
    // Past in every time zone; the server checks against the branch's day.
    date: day(-2),
    time: "10:00",
    description: "d",
    eventType: "Workshop",
    venue: "Hall",
    participants: 10,
  });
  expect(res.status, res.text).toBe(201);

  await page.goto(`/events/${res.json.data.id}`);
  await expect(page).toHaveTitle(`Event · ${APP}`);
  await page.getByRole("button", { name: "Mark completed" }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Mark completed" })
    .dblclick();
  await expect(page.getByText(/^Marked as completed/)).toHaveCount(1);
  await expect(
    page.getByRole("button", { name: "Mark completed" }),
  ).toHaveCount(0);

  await page.goto(`/tasks?unit=${unitA()}`);
  await expect(
    page.getByRole("button", {
      name: `Write the report for ${title}`,
      exact: true,
    }),
  ).toBeVisible();
  expect(errors).toEqual([]);
});

test("the landing page has a title, a description and a solid header", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page).toHaveTitle(APP);
  await expect(page.locator('meta[name="description"]')).toHaveAttribute(
    "content",
    /IEEE/,
  );
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  const background = await page
    .locator("header")
    .first()
    .evaluate((el) => getComputedStyle(el).backgroundColor);
  expect(background).toMatch(/^rgb\(/);
  await page.getByRole("link", { name: "Sign in" }).first().click();
  await expect(page).toHaveTitle(`Sign in · ${APP}`);
});
