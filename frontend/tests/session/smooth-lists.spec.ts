// Changing page keeps the old rows (dimmed) until the new ones arrive instead of blanking the
// table, and a society switch never shows the previous society's rows.
import { test, expect } from "@playwright/test";
import {
  api,
  fixtureToken,
  signIn,
  target,
  TEST_PASSWORD,
  USERS,
} from "./support";

test("next page keeps the current rows on screen, dimmed, until the new page arrives", async ({
  page,
}) => {
  const token = await fixtureToken("admin");
  const tag = `Smooth-${Date.now()}`;
  for (let i = 0; i < 22; i++) {
    const res = await api("POST", "/events", token, {
      societyId: target.ready.fixtures.societies.A.id,
      title: `${tag}-${String(i).padStart(2, "0")}`,
      date: new Date(Date.now() + (5 + i) * 86400000).toISOString(),
      time: "10:00",
      venue: "Hall",
      eventType: "Workshop",
      participants: 5,
      description: "x",
    });
    expect(res.status, res.text).toBe(201);
  }
  await signIn(page, USERS.admin.email, TEST_PASSWORD);
  await page.goto("/events");
  // real records, not the "Loading..." placeholder row the table shows while the read is pending
  await expect(page.locator("tbody")).not.toContainText("Loading...");
  await expect(page.locator("tbody tr").first()).toBeVisible();
  const pageOne = await page.locator("tbody tr").allInnerTexts();
  const before = pageOne.length;
  expect(before).toBeGreaterThan(0);

  await page.route("**/api/v1/events?*page=2*", async (route) => {
    await new Promise((r) => setTimeout(r, 1500));
    await route.continue();
  });
  await page.getByRole("button", { name: "Next page" }).first().click();
  // while page 2 is in flight the table is still there, marked busy
  await expect(page.locator('[aria-busy="true"]')).toBeVisible();
  // the rows on screen are still page 1's, not an emptied or loading table
  expect(await page.locator("tbody tr").allInnerTexts()).toEqual(pageOne);
  // and it settles on the new page: different rows
  await expect(page.locator('[aria-busy="true"]')).toHaveCount(0, {
    timeout: 10_000,
  });
  await expect(page.locator("tbody")).not.toContainText("Loading...");
  const pageTwo = await page.locator("tbody tr").allInnerTexts();
  expect(pageTwo.length).toBeGreaterThan(0);
  expect(pageTwo).not.toEqual(pageOne);
});
