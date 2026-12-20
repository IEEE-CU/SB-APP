// Imperative reads (units, societies, permissions, edit-form prefill) now go through the query
// cache, so a page that used to fire the same request several times (StrictMode, several
// components) asks once.
import { test, expect } from "@playwright/test";
import {
  api,
  fixtureToken,
  signIn,
  target,
  TEST_PASSWORD,
  USERS,
  watchApi,
} from "./support";

const count = (seen: { requests: { path: string }[] }, p: string) =>
  seen.requests.filter((r) => r.path.endsWith(p)).length;

test("a form page asks for units, societies and permissions once each", async ({
  page,
}) => {
  await signIn(page, USERS.admin.email, TEST_PASSWORD);
  await page.waitForLoadState("networkidle");
  const seen = watchApi(page);
  await page.goto("/events/new");
  await expect(page.getByLabel(/title/i).first()).toBeVisible();
  await page.waitForLoadState("networkidle");
  expect(count(seen, "/me/units")).toBeLessThanOrEqual(1);
  expect(count(seen, "/user/permissions")).toBeLessThanOrEqual(1);
  expect(count(seen, "/channels")).toBeLessThanOrEqual(1);
  expect(count(seen, "/societies")).toBeLessThanOrEqual(1);
});

test("an edit form prefills from one list read and one record read", async ({
  page,
}) => {
  const token = await fixtureToken("admin");
  const title = `Prefill-${Date.now()}`;
  const res = await api("POST", "/events", token, {
    societyId: target.ready.fixtures.societies.A.id,
    title,
    date: new Date(Date.now() + 5 * 86400000).toISOString(),
    time: "10:00",
    venue: "Hall 1",
    eventType: "Workshop",
    participants: 20,
    description: "x",
  });
  expect(res.status, res.text).toBe(201);
  const id = JSON.parse(res.text).data.id as string;
  await signIn(page, USERS.admin.email, TEST_PASSWORD);
  await page.waitForLoadState("networkidle");
  const seen = watchApi(page);
  await page.goto(`/events/${id}/edit`);
  await expect(page.getByLabel(/title/i).first()).toHaveValue(title);
  await page.waitForLoadState("networkidle");
  expect(
    seen.requests.filter((r) => r.path.endsWith(`/events/${id}`)).length,
  ).toBe(1);
});
