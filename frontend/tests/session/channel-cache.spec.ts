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
  api,
  connectTokens,
  fixtureToken,
  joinPackets,
  target,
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
    // the page is downloaded first: leaving again before it shows would close nothing
    await expect(
      page.getByRole("heading", { name: "Dashboard" }),
    ).toBeVisible();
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
    // the page is downloaded first: leaving again before it shows would close nothing
    await expect(
      page.getByRole("heading", { name: "Dashboard" }),
    ).toBeVisible();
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
    await page.getByRole("listbox").getByRole("option").first().click();
    await page
      .getByRole("button", { name: "Create channel", exact: true })
      .last()
      .click();
    await expect(
      page.getByRole("link", { name: new RegExp(name) }).first(),
    ).toBeVisible({ timeout: 20_000 });
  });
});

test.describe("society switch and reconnect", () => {
  test("switching society shows only that society's channels, never the other's", async ({
    page,
  }) => {
    const user = await disposableAdmin("switch");
    await signIn(page, user.email, OLD_PASSWORD);
    const admin = await fixtureToken("admin");
    const { A, B } = target.ready.fixtures.societies;
    const tag = `${Date.now() % 100000}`;
    const nameA = `only-a-${tag}`;
    const nameB = `only-b-${tag}`;
    for (const [name, societyId] of [
      [nameA, A.id],
      [nameB, B.id],
    ] as const) {
      const res = await api("POST", "/channels", admin, {
        name,
        type: "chat",
        societyId,
      });
      expect(res.status, res.text).toBe(201);
    }

    await page.goto("/dashboard");
    const watch = watchApi(page);
    const sidebar = page.getByRole("complementary");
    const pick = async (shortName: string) => {
      await sidebar
        .getByRole("button", { name: /All units|ITA|ITB/ })
        .first()
        .click();
      await page
        .getByRole("button", { name: new RegExp(`${shortName}$`) })
        .click();
    };

    await pick("ITA");
    await expect(
      sidebar.getByRole("link", { name: new RegExp(nameA) }),
    ).toBeVisible({ timeout: 20_000 });
    await expect(
      sidebar.getByRole("link", { name: new RegExp(nameB) }),
    ).toHaveCount(0);

    await pick("ITB");
    await expect(
      sidebar.getByRole("link", { name: new RegExp(nameB) }),
    ).toBeVisible({ timeout: 20_000 });
    await expect(
      sidebar.getByRole("link", { name: new RegExp(nameA) }),
    ).toHaveCount(0);

    // switching back is answered from the cache: A's channel is back with no loading flash
    await pick("ITA");
    await expect(
      sidebar.getByRole("link", { name: new RegExp(nameA) }),
    ).toBeVisible({ timeout: 5_000 });
    await expect(
      sidebar.getByRole("link", { name: new RegExp(nameB) }),
    ).toHaveCount(0);

    const asked = watch.requests.filter(
      (r) => r.method === "GET" && r.path.endsWith("/channels"),
    ).length;
    expect(
      asked,
      "one channel list request per society at most while switching",
    ).toBeLessThanOrEqual(4);
  });

  test("a message sent while the connection was down is there after it reconnects", async ({
    page,
  }) => {
    const user = await disposableAdmin("offline-gap");
    const wire = await watchWire(page);
    await signIn(page, user.email, OLD_PASSWORD);
    const list = await api(
      "GET",
      "/channels",
      (await storedToken(page)) as string,
    );
    const channelId = list.json.data.find(
      (c: { name: string }) => c.name === "general",
    ).id as string;
    await page.goto("/channels/general");
    await expect
      .poll(() => connectTokens(wire).length, { timeout: 20_000 })
      .toBeGreaterThan(0);
    await expect
      .poll(() => joinPackets(wire).some((p) => p.includes(channelId)), {
        timeout: 20_000,
      })
      .toBe(true);

    await page.context().setOffline(true);
    await expect
      .poll(() => wire.sockets.at(-1)?.closed, { timeout: 20_000 })
      .toBe(true);
    const text = stamp();
    await postChannelMessage(channelId, text); // the server never sends this one to the closed socket
    await page.context().setOffline(false);

    await expect(page.getByText(text)).toHaveCount(1, { timeout: 30_000 });
  });
});
