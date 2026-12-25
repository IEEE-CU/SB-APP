// Real-browser behaviour of the pages that read through TanStack Query: a write on one page must
// show up on the others (invalidation), deletes must not refetch the removed record, optimistic
// updates must apply and revert, and read failures must show an error with a retry.
import { test, expect, type Page } from "@playwright/test";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  api,
  fixtureToken,
  signIn,
  target,
  TEST_PASSWORD,
  USERS,
  watchApi,
} from "./support";

const here = path.dirname(fileURLToPath(import.meta.url));
const nodeRequire = createRequire(import.meta.url);
const { withDatabase } = nodeRequire(
  path.resolve(here, "../../../backend/test/integration/helpers/target.js"),
);

const stamp = (label: string) =>
  `${label}-${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
const societyA = () => target.ready.fixtures.societies.A.id as string;

test.beforeAll(async () => {
  // The harness catalogue has no roles_access permissions; the administrator's "everything" is
  // derived from the catalogue, so add the ones the admin pages need.
  await withDatabase(target, async (prisma: any) => {
    for (const action of ["view", "create", "edit", "delete"]) {
      await prisma.permission.upsert({
        where: { key: `roles_access:${action}` },
        update: {},
        create: {
          module: "roles_access",
          action,
          key: `roles_access:${action}`,
        },
      });
    }
  });
});

async function adminPage(page: Page, who: "admin" | "chairA" = "admin") {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(`pageerror ${e.message}`));
  const seen = watchApi(page);
  await signIn(page, USERS[who].email, TEST_PASSWORD);
  return { errors, seen };
}

async function seedEvent(title: string) {
  const token = await fixtureToken("admin");
  const res = await api("POST", "/events", token, {
    societyId: societyA(),
    title,
    date: new Date(Date.now() + 5 * 86400000).toISOString(),
    time: "10:00",
    venue: "Hall 1",
    eventType: "Workshop",
    participants: 20,
    description: "Seeded by the browser spec",
  });
  expect(res.status, res.text).toBe(201);
  return res.json.data as { id: string; slug?: string };
}

test("events: a created event appears in the list, opens, edits, and a delete does not refetch the removed record", async ({
  page,
}) => {
  const { errors, seen } = await adminPage(page);
  const title = stamp("Evt");
  const ev = await seedEvent(title);

  await page.goto("/events");
  await expect(page.getByText(title)).toBeVisible();
  await page.getByText(title).click();
  await expect(page).toHaveURL(/\/events\/[^/]+$/);
  await expect(page.getByRole("heading", { name: title })).toBeVisible();

  // Edit through the form; the detail page and the list must both show the new title.
  const renamed = `${title}-renamed`;
  await page.getByRole("button", { name: "Edit" }).click();
  await expect(page).toHaveURL(/\/edit$/);
  await page.getByLabel(/title/i).first().fill(renamed);
  await page.getByRole("button", { name: /save|update/i }).click();
  await expect(page.getByRole("heading", { name: renamed })).toBeVisible();
  await page.goto("/events");
  await expect(page.getByText(renamed)).toBeVisible();
  await expect(page.getByText(title, { exact: true })).toHaveCount(0);

  // Delete from the detail page.
  await page.getByText(renamed).click();
  await page.getByRole("button", { name: "Delete" }).click();
  seen.requests.length = 0;
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Delete" })
    .click();
  await expect(page).toHaveURL(/\/events$/);
  await expect(page.getByText(renamed)).toHaveCount(0);
  await page.waitForTimeout(800);
  const refetchedRemoved = seen.requests.filter(
    (r) => r.method === "GET" && r.path.endsWith(`/events/${ev.id}`),
  );
  expect(refetchedRemoved, "the deleted event was fetched again").toEqual([]);
  expect(seen.responses.filter((r) => r.status === 404)).toEqual([]);
  expect(errors).toEqual([]);
});

test("tasks: create, a tick that persists, a failed untick that stays, and delete", async ({
  page,
}) => {
  const { errors } = await adminPage(page);
  await page.goto("/tasks");
  await page.getByLabel("Unit", { exact: true }).selectOption({ label: "ITA" });
  const title = stamp("Task");
  await page.getByRole("button", { name: "New task" }).click();
  await page.getByLabel("Title *").fill(title);
  await page.getByRole("button", { name: "Create task" }).click();
  await expect(page.getByText(title)).toBeVisible();

  // Tick: saved, and survives a reload (server agrees).
  const toggleSaved = page.waitForResponse(
    (r) =>
      r.request().method() === "PATCH" &&
      /\/api\/v1\/tasks\/[^/?]+$/.test(new URL(r.url()).pathname) &&
      r.ok(),
  );
  await page
    .getByRole("checkbox", { name: `Mark ${title} as complete` })
    .click();
  await expect(
    page.getByRole("checkbox", { name: `Mark ${title} as incomplete` }),
  ).toBeVisible();
  await toggleSaved; // the reload below must not cancel the save
  await page.reload();
  await page.getByLabel("Unit", { exact: true }).selectOption({ label: "ITA" });
  await expect(
    page.getByRole("checkbox", { name: `Mark ${title} as incomplete` }),
  ).toBeVisible();

  // A failing write leaves the task as it was.
  await page.route("**/api/v1/tasks/*", (route) =>
    route.request().method() === "PATCH"
      ? route.fulfill({ status: 500, json: { message: "boom" } })
      : route.continue(),
  );
  await page
    .getByRole("checkbox", { name: `Mark ${title} as incomplete` })
    .click();
  await expect(
    page.getByRole("checkbox", { name: `Mark ${title} as incomplete` }),
  ).toBeVisible();
  await page.unroute("**/api/v1/tasks/*");

  // Delete, from the task's own panel.
  const deleted = page.waitForResponse(
    (r) =>
      r.request().method() === "DELETE" &&
      /\/api\/v1\/tasks\/[^/?]+$/.test(new URL(r.url()).pathname) &&
      r.ok(),
  );
  await page.getByRole("button", { name: title, exact: true }).click();
  await page.getByRole("button", { name: "Delete task" }).click();
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(
    page.getByRole("button", { name: title, exact: true }),
  ).toHaveCount(0);
  await deleted; // the reload below must not cancel the delete
  // wait for the list read after the reload, so "absent" means "loaded and not there";
  // registered before the reload because the persisted society can start the read at once
  const reloaded = page.waitForResponse(
    (r) =>
      r.request().method() === "GET" &&
      new URL(r.url()).pathname.endsWith("/api/v1/tasks") &&
      r.ok(),
  );
  await page.reload();
  await page.getByLabel("Unit", { exact: true }).selectOption({ label: "ITA" });
  await reloaded;
  await expect(page.getByRole("button", { name: "New task" })).toBeVisible();
  await expect(page.getByText(title)).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("a list read that fails shows an error and Retry recovers", async ({
  page,
}) => {
  await adminPage(page);
  await page.route("**/api/v1/events?*", (route) =>
    route.fulfill({ status: 403, json: { message: "nope" } }),
  );
  await page.goto("/events");
  await expect(page.getByRole("button", { name: /retry/i })).toBeVisible();
  await page.unroute("**/api/v1/events?*");
  await page.getByRole("button", { name: /retry/i }).click();
  await expect(page.getByRole("button", { name: /retry/i })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Events" })).toBeVisible();
});

test("calendar: a custom event is created, and an event deleted elsewhere disappears without a reload", async ({
  page,
}) => {
  const { errors } = await adminPage(page, "chairA");
  await page.goto("/calendar");
  const title = stamp("Cal");
  await page.getByRole("button", { name: "Add event", exact: true }).click();
  await page.getByLabel("Event title *").fill(title);
  await page.getByRole("button", { name: "Save event" }).click();
  await expect(page.getByText(title).first()).toBeVisible();

  // An event seeded for today shows on the calendar; deleting it from its detail page (client-side
  // navigation only) must remove it from the cached calendar.
  const evTitle = stamp("EvCal");
  const token = await fixtureToken("admin");
  const res = await api("POST", "/events", token, {
    societyId: societyA(),
    title: evTitle,
    date: new Date().toISOString(),
    time: "09:00",
    venue: "Hall",
    eventType: "Workshop",
    participants: 5,
    description: "x",
  });
  expect(res.status, res.text).toBe(201);
  await page.getByRole("link", { name: "Events" }).first().click();
  await expect(page.getByText(evTitle)).toBeVisible();
  await page.getByRole("link", { name: "Calendar" }).first().click();
  await expect(page.getByText(evTitle).first()).toBeVisible();
  await page.getByRole("link", { name: "Events" }).first().click();
  await page.getByText(evTitle).click();
  await page.getByRole("button", { name: "Delete" }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Delete" })
    .click();
  await expect(page).toHaveURL(/\/events$/);
  await page.getByRole("link", { name: "Calendar" }).first().click();
  await expect(page.getByRole("heading", { name: "Calendar" })).toBeVisible();
  await expect(page.getByText(evTitle)).toHaveCount(0);
  expect(errors).toEqual([]);
});
