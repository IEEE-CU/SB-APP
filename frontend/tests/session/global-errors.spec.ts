// One place decides what the user hears about failed reads: a wrong password stays on the form,
// an ended session explains itself on the sign-in page, and a failed refresh of data already on
// screen says so once instead of staying silent.
import { test, expect } from "@playwright/test";
import {
  api,
  fixtureToken,
  signIn,
  target,
  TEST_PASSWORD,
  USERS,
} from "./support";

test("a wrong password shows the error on the form without reloading the page", async ({
  page,
}) => {
  await page.goto("/login");
  await page.evaluate(() => {
    (window as unknown as { marker: string }).marker = "same-document";
  });
  await page.getByLabel(/email/i).fill(USERS.admin.email);
  await page.getByLabel(/password/i).fill("definitely-not-the-password");
  await page.getByRole("button", { name: /sign in|log in/i }).click();
  await expect(
    page.getByText(/invalid email or password/i).first(),
  ).toBeVisible();
  expect(
    await page.evaluate(
      () => (window as unknown as { marker?: string }).marker,
    ),
  ).toBe("same-document");
  await expect(page).toHaveURL(/\/login/);
});

test("an ended session sends the user to sign-in and says why, once", async ({
  page,
}) => {
  await signIn(page, USERS.admin.email, TEST_PASSWORD);
  await page.route("**/api/v1/projects?*", (route) =>
    route.fulfill({
      status: 401,
      contentType: "application/json",
      body: JSON.stringify({ success: false, message: "Token expired" }),
    }),
  );
  await page.goto("/projects", { waitUntil: "commit" }).catch(() => {});
  await expect(page).toHaveURL(/\/login/);
  await expect(page.getByText(/your session ended/i)).toHaveCount(1);
  expect(await page.evaluate(() => localStorage.getItem("token"))).toBeNull();
  // a reload of the sign-in page does not repeat it
  await page.reload();
  await expect(page.getByText(/your session ended/i)).toHaveCount(0);
});

test("a failed refresh of data already shown says so once; the rows stay", async ({
  page,
}) => {
  const created = await api("POST", "/events", await fixtureToken("admin"), {
    societyId: target.ready.fixtures.societies.A.id,
    title: `Shown-${Date.now()}`,
    date: new Date(Date.now() + 9 * 86400000).toISOString(),
    time: "10:00",
    venue: "Hall",
    eventType: "Workshop",
    participants: 5,
    description: "kept on screen",
  });
  expect(created.status, created.text).toBe(201);
  await page.clock.install();
  await signIn(page, USERS.admin.email, TEST_PASSWORD);
  await page.goto("/events");
  const rows = page.locator("tbody tr");
  await expect(rows.first()).toContainText(/Shown-/);
  const before = await rows.count();

  await page
    .getByRole("link", { name: "Projects", exact: true })
    .first()
    .click();
  await expect(page).toHaveURL(/\/projects/);
  await page.clock.fastForward(120_000); // events are stale now
  await page.route("**/api/v1/events?*", (route) =>
    route.fulfill({
      status: 500,
      contentType: "application/json",
      body: JSON.stringify({ success: false, message: "boom" }),
    }),
  );
  await page.getByRole("link", { name: "Events", exact: true }).first().click();
  await expect(page.getByText(/couldn't refresh/i)).toHaveCount(1, {
    timeout: 20_000,
  });
  expect(await rows.count()).toBe(before);
});
