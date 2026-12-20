// Walks every page that was moved to TanStack Query, signed in as the fixture administrator, and
// fails on any uncaught page error, console error or unexpected API failure.
import { test, expect } from "@playwright/test";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { signIn, target, USERS, TEST_PASSWORD, watchApi } from "./support";

const here = path.dirname(fileURLToPath(import.meta.url));
const { withDatabase } = createRequire(import.meta.url)(
  path.resolve(here, "../../../backend/test/integration/helpers/target.js"),
);

test.beforeAll(async () => {
  // The harness catalogue lacks roles_access permissions, so the administrator would get 403 on /roles.
  await withDatabase(target, async (db: any) => {
    for (const action of ["view", "create", "edit", "delete"]) {
      await db.collection("permissions").updateOne(
        { key: `roles_access:${action}` },
        {
          $setOnInsert: {
            module: "roles_access",
            action,
            key: `roles_access:${action}`,
          },
        },
        { upsert: true },
      );
    }
  });
});

const ROUTES = [
  "/dashboard",
  "/profile",
  "/societies",
  "/events",
  "/projects",
  "/reports",
  "/announcements",
  "/tasks",
  "/calendar",
  "/opportunities",
  "/officers",
  "/admin/users",
  "/boards",
  "/community",
  "/events/new",
  "/projects/new",
  "/reports/new",
  "/announcements/new",
  "/societies/new",
];

test("every migrated route renders for the administrator without errors", async ({
  page,
}) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(`pageerror ${e.message}`));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(`console ${m.text()}`);
  });
  const seen = watchApi(page);
  await signIn(page, USERS.admin.email, TEST_PASSWORD);
  for (const route of ROUTES) {
    await page.goto(route, { waitUntil: "domcontentloaded", timeout: 30_000 });
    // this route's own reads must finish before moving on, or its errors surface on the next page
    await page.waitForLoadState("networkidle");
    await expect(page.locator("body")).not.toContainText("Loading...");
    await expect(page.locator("body")).not.toContainText(
      "Something went wrong",
    );
  }
  const bad = seen.responses.filter((r) => r.status >= 400);
  expect(bad.map((r) => `${r.status} ${r.path}`)).toEqual([]);
  expect(errors).toEqual([]);
});
