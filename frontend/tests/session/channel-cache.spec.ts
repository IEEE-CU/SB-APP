// Channels and messages live in the query cache; sockets patch it.
import { test, expect } from "@playwright/test";
import {
  disposableAdmin,
  expectDelivery,
  firstChannelId,
  OLD_PASSWORD,
  openProbe,
  postChannelMessage,
  signIn,
  spaNavigate,
  storedToken,
  watchApi,
  watchWire,
} from "./support";

const stamp = () => `cache-${Date.now()}-${Math.floor(Math.random() * 1e6)}`;

test.describe.configure({ mode: "serial" });

test.describe("channels and messages through the cache", () => {
  test("reopening a channel shows its messages at once and asks the server once more", async ({
    page,
  }) => {
    const user = await disposableAdmin("reopen");
    await signIn(page, user.email, OLD_PASSWORD);
    const channelId = await firstChannelId((await storedToken(page)) as string);
    const text = stamp();
    await postChannelMessage(channelId, text);

    const watch = watchApi(page);
    await page.goto("/channels/general");
    await expect(page.getByText(text)).toBeVisible({ timeout: 20_000 });
    const loads = () =>
      watch.requests.filter(
        (r) =>
          r.method === "GET" &&
          r.path.endsWith(`/channels/${channelId}/messages`),
      ).length;
    await expect.poll(loads).toBe(1);

    await spaNavigate(page, "/dashboard");
    const before = loads();
    await spaNavigate(page, "/channels/general");
    // the cached list is on screen straight away, not behind a loading state
    await expect(page.getByText(text)).toBeVisible({ timeout: 2_000 });
    await expect
      .poll(loads, { message: "the reopened channel never refreshed" })
      .toBe(before + 1);
    await page.waitForTimeout(1_000);
    expect(loads(), "more than one refresh for one open").toBe(before + 1);
  });

  test("a message sent while the page is open appears once, without a reload", async ({
    page,
  }) => {
    const user = await disposableAdmin("live");
    const wire = await watchWire(page);
    await signIn(page, user.email, OLD_PASSWORD);
    const channelId = await firstChannelId((await storedToken(page)) as string);
    const probe = await openProbe(channelId);
    await page.goto("/channels/general");
    await expectDelivery(wire, probe, channelId, "joined");

    const text = stamp();
    await postChannelMessage(channelId, text);
    await expect(page.getByText(text)).toHaveCount(1, { timeout: 20_000 });

    // coming back later still shows it exactly once (cache + refresh never double it)
    await spaNavigate(page, "/dashboard");
    await spaNavigate(page, "/channels/general");
    await expect(page.getByText(text)).toHaveCount(1, { timeout: 20_000 });
    await page.waitForTimeout(1_000);
    await expect(page.getByText(text)).toHaveCount(1);
    await probe.close();
  });

  test("a channel created from the sidebar shows up without a reload", async ({
    page,
  }) => {
    const user = await disposableAdmin("create");
    await signIn(page, user.email, OLD_PASSWORD);
    await page.goto("/dashboard");
    await page.getByRole("button", { name: "Create channel" }).first().click();
    const name = `fresh-${Date.now() % 100000}`;
    await page.getByLabel("Channel name").fill(name);
    await page.getByRole("button", { name: /Unit:/ }).click();
    await page.getByRole("option").first().click();
    await page
      .getByRole("button", { name: "Create channel", exact: true })
      .last()
      .click();
    await expect(
      page.getByRole("link", { name: new RegExp(name) }).first(),
    ).toBeVisible({ timeout: 20_000 });
  });
});
