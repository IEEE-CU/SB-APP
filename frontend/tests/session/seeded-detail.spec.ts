// A detail page opened from a list shows at once from the cached row and asks for the full
// record without waiting for its own 100-row list; resting the pointer on a row warms the record.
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

async function makeEvent(title: string, description: string) {
  const token = await fixtureToken("admin");
  const res = await api("POST", "/events", token, {
    societyId: target.ready.fixtures.societies.A.id,
    title,
    date: new Date(Date.now() + 9 * 86400000).toISOString(),
    time: "10:00",
    venue: "Hall",
    eventType: "Workshop",
    participants: 5,
    description,
  });
  expect(res.status, res.text).toBe(201);
}

test("row click opens the detail from the cache without waiting for the 100-row list", async ({
  page,
}) => {
  const title = `Seeded-${Date.now()}`;
  await makeEvent(title, "full description text");
  await signIn(page, USERS.admin.email, TEST_PASSWORD);
  await page.goto("/events");
  const row = page.locator("tbody tr", { hasText: title });
  await expect(row).toBeVisible();

  // the 100-row list would take 5 s; the page must not depend on it
  // watchApi keeps only the path (no query string), so count the 100-row requests here
  let bigListRequests = 0;
  await page.route("**/api/v1/events?*limit=100*", async (route) => {
    bigListRequests += 1;
    await new Promise((r) => setTimeout(r, 5000));
    await route.continue();
  });
  const watch = watchApi(page);
  await row.hover();
  await expect
    .poll(
      () =>
        watch.requests.filter(
          (r) => r.method === "GET" && /\/events\/[a-f0-9-]{36}$/.test(r.path),
        ).length,
    )
    .toBe(1);
  await row.click();
  await expect(page.getByRole("heading", { name: title }).first()).toBeVisible({
    timeout: 3000,
  });
  await expect(page.getByText("full description text").first()).toBeVisible();
  const detailGets = watch.requests.filter(
    (r) => r.method === "GET" && /\/events\/[a-f0-9-]{36}$/.test(r.path),
  );
  // hover warmed it; the page used that copy instead of asking a second time
  expect(detailGets.length).toBe(1);
  expect(bigListRequests, "the 100-row list was requested").toBe(0);
});

test("a record deleted elsewhere shows not-found, not the stale list row", async ({
  page,
}) => {
  const title = `Gone-${Date.now()}`;
  await makeEvent(title, "to be deleted");
  await signIn(page, USERS.admin.email, TEST_PASSWORD);
  await page.goto("/events");
  const row = page.locator("tbody tr", { hasText: title });
  await expect(row).toBeVisible();
  // delete it behind the page's back
  const token = await fixtureToken("admin");
  const list = await api("GET", "/events?limit=100", token);
  const id = (
    JSON.parse(list.text).data as { id: string; title: string }[]
  ).find((e) => e.title === title)!.id;
  expect((await api("DELETE", `/events/${id}`, token)).status).toBe(200);
  await row.click();
  await expect(
    page.getByText(/not found|no longer|doesn't exist/i).first(),
  ).toBeVisible({
    timeout: 8000,
  });
});
