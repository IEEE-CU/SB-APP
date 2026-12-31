import { expect, test, type Page } from "@playwright/test";
import { target, signIn, TEST_PASSWORD, USERS, withDatabase } from "./support";

const WORD = "qvortex";
const { users, societies } = target.ready.fixtures;

const results = (page: Page) =>
  page.getByRole("listbox", { name: "Search results" });
const searchFor = async (page: Page, text: string) => {
  const box = page.getByRole("combobox", { name: "Search the branch" });
  // right after a sign-in the header may not be listening yet; pressing again is harmless
  await expect(async () => {
    await page.keyboard.press("Control+k");
    await expect(box).toBeVisible({ timeout: 1000 });
  }).toPass();
  await box.fill(text);
};

test.beforeAll(async () => {
  await withDatabase(target, async (prisma: any) => {
    for (const [societyId, unit] of [
      [societies.A.id, "Alpha"],
      [societies.B.id, "Beta"],
    ]) {
      await prisma.event.create({
        data: {
          societyId,
          title: `${WORD} ${unit} event`,
          date: new Date("2026-01-05"),
          eventType: "Workshop",
          status: "COMPLETED",
          participants: 1,
          description: "x",
        },
      });
    }
    for (let i = 1; i <= 7; i++)
      await prisma.event.create({
        data: {
          societyId: societies.A.id,
          title: `zzmany ${i}`,
          date: new Date(`2025-02-0${i}`),
          eventType: "Workshop",
          status: "DRAFT",
          participants: 1,
          description: "x",
        },
      });
    await prisma.note.create({
      data: {
        societyId: societies.A.id,
        authorId: users.chairA.id,
        title: `${WORD} minutes`,
        content: "<p>agreed</p>",
        isPublic: true,
      },
    });
  });
});

test("Ctrl+K finds only the caller's unit and opens what is picked", async ({
  page,
}) => {
  await signIn(page, USERS.chairA.email, TEST_PASSWORD);
  await searchFor(page, WORD);
  const options = results(page).getByRole("option");
  await expect(options).toHaveCount(2);
  await expect(options.filter({ hasText: "Beta" })).toHaveCount(0);

  // arrow keys move, Enter opens: events come before documents
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/notes$/);
  await expect(page.getByLabel(/title/i)).toHaveValue(`${WORD} minutes`);

  // from the page itself, and with Escape closing
  await searchFor(page, `${WORD} Alpha`);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.getByRole("button", { name: "Search", exact: true }).click();
  await page
    .getByRole("combobox", { name: "Search the branch" })
    .fill(`${WORD} Alpha`);
  await results(page)
    .getByRole("option", { name: /Alpha event/ })
    .click();
  await expect(page).toHaveURL(/\/events\//);
  await expect(
    page.getByRole("heading", { name: `${WORD} Alpha event` }),
  ).toBeVisible();

  await searchFor(page, "nothing-at-all-zz");
  await expect(page.getByText("Nothing found.")).toBeVisible();
});

test("the dashboard shows the unit's figures, also on a phone", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await signIn(page, USERS.chairA.email, TEST_PASSWORD);
  const box = page
    .locator("section")
    .filter({ has: page.getByRole("heading", { name: "Societies" }) });
  await expect(box.getByText("Held", { exact: true })).toBeVisible();
  // every column fits: nothing to scroll sideways to
  const hidden = await box
    .locator("table")
    .evaluate((t) => t.scrollWidth - t.parentElement!.clientWidth);
  expect(hidden).toBeLessThanOrEqual(0);
  await expect(box.locator("tbody tr")).toHaveCount(1);
  await searchFor(page, WORD);
  await expect(results(page).getByRole("option").first()).toBeVisible();
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
});

test("projects, messages, matched text, see all, filters and recent items", async ({
  page,
}) => {
  const channel = target.ready.fixtures.channels.A;
  await withDatabase(target, async (prisma: any) => {
    await prisma.project.create({
      data: {
        societyId: societies.A.id,
        title: "Solar bench",
        category: "TECHNICAL_PROJECT",
        sanctioningBody: "IEEE",
        amountSanctioned: "1",
        startDate: new Date("2026-01-01"),
        description: "<p>charges phones using zzpanel cells</p>",
      },
    });
    await prisma.message.create({
      data: {
        societyId: societies.A.id,
        channelId: channel.id,
        authorId: users.chairA.id,
        body: "the zzpanel order arrived",
        plainText: "the zzpanel order arrived",
      },
    });
  });
  await signIn(page, USERS.chairA.email, TEST_PASSWORD);
  const options = results(page).getByRole("option");

  await searchFor(page, "zzpanel");
  await expect(options).toHaveCount(2);
  await expect(options.filter({ hasText: "charges phones" })).toContainText(
    "Solar bench",
  );
  await options.filter({ hasText: "order arrived" }).click();
  await expect(page).toHaveURL(new RegExp(`/channels/${channel.id}`));
  await expect(page.getByText("the zzpanel order arrived")).toBeVisible();

  // what was opened is offered again, without the words of the message
  await page.keyboard.press("Control+k");
  await expect(options).toHaveCount(1);
  await expect(options).toContainText(`#${channel.name}`);
  await expect(options).not.toContainText("zzpanel");

  await page
    .getByRole("combobox", { name: "Search the branch" })
    .fill("zzmany");
  await expect(options).toHaveCount(6);
  await results(page).getByRole("option", { name: "See all events" }).click();
  await expect(options).toHaveCount(7);
  await page.getByRole("button", { name: "Projects", exact: true }).click();
  await expect(
    page.getByRole("combobox", { name: "Search the branch" }),
  ).toBeFocused();
  await expect(page.getByText("Nothing found.")).toBeVisible();
  await page.getByRole("button", { name: "All", exact: true }).click();
  await expect(options).toHaveCount(6);
});

test("a dashboard figure opens the list behind it", async ({ page }) => {
  await signIn(page, USERS.chairA.email, TEST_PASSWORD);
  await page.getByLabel("Term").selectOption("2025");
  await expect(page).toHaveURL(/term=2025/);
  await page.getByRole("button", { name: /events held/ }).click();
  await expect(page).toHaveURL(/\/events\?held=1&unit=.*&term=2025/);
  await expect(page.getByText(`${WORD} Alpha event`)).toBeVisible();
  await expect(page.locator("tbody tr")).toHaveCount(1);
  await page.getByRole("button", { name: "Show all" }).click();
  await expect(page).toHaveURL(/\/events$/);
  // an event of an earlier term is listed again
  await expect(page.getByText("zzmany 7")).toBeVisible();
});

test("signing out forgets the recent items", async ({ page }) => {
  await signIn(page, USERS.chairA.email, TEST_PASSWORD);
  await searchFor(page, WORD);
  await results(page)
    .getByRole("option", { name: /Alpha event/ })
    .click();
  await expect(page).toHaveURL(/\/events\//);
  const kept = () =>
    page.evaluate(() =>
      Object.keys(localStorage).filter((k) => k.startsWith("recent-search:")),
    );
  expect(await kept()).toHaveLength(1);
  await page.getByRole("button", { name: /sign out|log ?out/i }).click();
  await expect(page).toHaveURL(/\/login/);
  expect(await kept()).toHaveLength(0);
});

test("an expired session forgets the recent items", async ({ page }) => {
  await signIn(page, USERS.chairA.email, TEST_PASSWORD);
  await searchFor(page, WORD);
  await results(page)
    .getByRole("option", { name: /Alpha event/ })
    .first()
    .click();
  await expect(page).toHaveURL(/\/events\//);
  const kept = () =>
    page.evaluate(() =>
      Object.keys(localStorage).filter((k) => k.startsWith("recent-search:")),
    );
  expect(await kept()).toHaveLength(1);
  await page.context().clearCookies();
  await page.reload();
  await expect(page).toHaveURL(/\/login/);
  expect(await kept()).toHaveLength(0);
});

test("a search result does not silently discard a note being written", async ({
  page,
}) => {
  // with a unit picked, search still finds other units' reports for an administrator
  await withDatabase(target, (prisma: any) =>
    prisma.projectReport.create({
      data: {
        societyId: societies.B.id,
        title: "qelsewhere report",
        description: "x",
        status: "DRAFT",
      },
    }),
  );
  await signIn(page, USERS.admin.email, TEST_PASSWORD);
  const options = results(page).getByRole("option");
  await searchFor(page, `${WORD} minutes`);
  await options.first().click();
  const title = page.getByLabel(/title/i);
  await expect(title).toHaveValue(`${WORD} minutes`);
  await title.fill("half written");

  await searchFor(page, "qelsewhere");
  await options.first().click();
  await page.getByRole("button", { name: "Keep editing" }).click();
  await expect(title).toHaveValue("half written");

  await searchFor(page, "qelsewhere");
  await options.first().click();
  await page.getByRole("button", { name: "Discard and open" }).click();
  await expect(page).toHaveURL(/\/reports\//);
});

test("another unit drops the list's filter; sorting and the dialog work by keyboard", async ({
  page,
}) => {
  await signIn(page, USERS.admin.email, TEST_PASSWORD);
  await page.getByLabel("Term").selectOption("2025");
  await page
    .getByRole("button", { name: /events held/ })
    .first()
    .click();
  await expect(page).toHaveURL(/\/events\?held=1&unit=.*term=2025/);
  await page.getByTitle("All units").click();
  await page
    .getByRole("button", { name: new RegExp(societies.B.name) })
    .click();
  await expect(page).toHaveURL(/\/events$/);

  const sort = page.getByRole("button", { name: "Title", exact: true });
  await sort.focus();
  await page.keyboard.press("Enter");
  await expect(
    page.getByRole("columnheader", { name: "Title" }),
  ).toHaveAttribute("aria-sort", /ending/);

  const opener = page.getByRole("button", { name: "Search", exact: true });
  await opener.click();
  const dialog = page.getByRole("dialog");
  for (const key of ["Shift+Tab", "Tab", "Tab", "Tab", "Tab", "Tab", "Tab"]) {
    await page.keyboard.press(key);
    await expect(dialog.locator(":focus")).toHaveCount(1);
  }
  await page.keyboard.press("Escape");
  await expect(opener).toBeFocused();
});

test("a chat still being opened is dropped when search closes", async ({
  page,
}) => {
  await signIn(page, USERS.chairA.email, TEST_PASSWORD);
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route("**/api/v1/conversations", async (route) => {
    if (route.request().method() === "POST") await held;
    await route.continue();
  });
  await searchFor(page, "Integration Member A");
  const sent = page.waitForRequest(
    (r) => r.method() === "POST" && r.url().endsWith("/conversations"),
  );
  await results(page)
    .getByRole("option", { name: /Send a message/ })
    .click();
  await sent;
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  const answered = page.waitForResponse(
    (r) =>
      r.request().method() === "POST" && r.url().endsWith("/conversations"),
  );
  release();
  await (await answered).finished();
  await page.waitForTimeout(500);
  await expect(page).toHaveURL(/\/dashboard/);
});

test("the unit loading for the first time keeps the address's filters", async ({
  page,
}) => {
  await signIn(page, USERS.chairA.email, TEST_PASSWORD);
  await page.addInitScript(() => localStorage.removeItem("activeSocietyId"));
  const address = `/events?unit=${societies.B.id}&term=2025`;
  await page.goto(address);
  await expect
    .poll(() => page.evaluate(() => localStorage.getItem("activeSocietyId")))
    .toBe(societies.A.id);
  await page.waitForTimeout(500);
  expect(page.url()).toContain(address);
});

test("a failed unit switch leaves a later pick and a cleared session alone", async ({
  page,
}) => {
  await signIn(page, USERS.chairA.email, TEST_PASSWORD);
  // the server refuses the made-up units below, which would clear the active one
  await page.route("**/api/v1/**", () => {});
  // the app's own modules, as the dev server serves them
  const ended = await page.evaluate(async () => {
    const load = (path: string) => import(/* @vite-ignore */ path);
    const { showUnit } = await load("/src/lib/showUnit.ts");
    const { useAuthStore } = await load("/src/store/authStore.ts");
    const { useSocietyStore } = await load("/src/store/societyStore.ts");
    const [a, b, c] = ["a", "b", "c"].map((id) => ({
      id,
      name: id,
      shortName: id,
    }));
    const again: string[] = [];
    const waiting: ((ok: boolean) => void)[] = [];
    useAuthStore.setState({
      fetchPermissions: () =>
        new Promise<boolean>((resolve) => waiting.push(resolve)),
    });
    // the unit picker reloads from its cache when the function changes: let it
    await new Promise((resolve) => setTimeout(resolve, 500));
    const failing = async (meanwhile: () => void) => {
      useSocietyStore.setState({ societies: [a, b, c], seesAll: false });
      useSocietyStore.getState().setActiveSociety(a);
      const switching = showUnit("b").catch(() => "failed");
      const answer = waiting[waiting.length - 1];
      // the same unit picked again waits for the same answer
      let early = "waiting";
      const second = showUnit("b").then(
        () => (early = "done"),
        () => (early = "failed"),
      );
      await new Promise((resolve) => setTimeout(resolve, 50));
      again.push(early);
      meanwhile();
      answer(false);
      await second;
      again.push(early);
      return [await switching, useSocietyStore.getState().activeSocietyId];
    };
    return {
      again,
      untouched: await failing(() => {}),
      picked: await failing(() =>
        useSocietyStore.getState().setActiveSociety(c),
      ),
      cleared: await failing(() => useSocietyStore.getState().reset()),
    };
  });
  expect(ended).toEqual({
    again: ["waiting", "failed", "waiting", "failed", "waiting", "failed"],
    untouched: ["failed", "a"],
    picked: ["failed", "c"],
    cleared: ["failed", null],
  });
});

test("asking to see all calls off a chat still being opened", async ({
  page,
}) => {
  await signIn(page, USERS.chairA.email, TEST_PASSWORD);
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route("**/api/v1/conversations", async (route) => {
    if (route.request().method() === "POST") await held;
    await route.continue();
  });
  await searchFor(page, "Integration Member A");
  const sent = page.waitForRequest(
    (r) => r.method() === "POST" && r.url().endsWith("/conversations"),
  );
  await results(page)
    .getByRole("option", { name: /Send a message/ })
    .click();
  await sent;
  await page
    .getByRole("combobox", { name: "Search the branch" })
    .fill("zzmany");
  await results(page).getByRole("option", { name: "See all events" }).click();
  const answered = page.waitForResponse(
    (r) =>
      r.request().method() === "POST" && r.url().endsWith("/conversations"),
  );
  release();
  await (await answered).finished();
  await page.waitForTimeout(500);
  await expect(page).toHaveURL(/\/dashboard/);
  await expect(page.getByRole("dialog")).toBeVisible();
});

test("the list's filters are dropped only by a unit switch that succeeds", async ({
  page,
}) => {
  await signIn(page, USERS.chairA.email, TEST_PASSWORD);
  const address = `/events?unit=${societies.A.id}&term=2025`;
  await page.goto(address);
  await expect(page.getByTitle("Search (Ctrl+K)")).toBeVisible();
  await expect
    .poll(() => page.evaluate(() => localStorage.getItem("activeSocietyId")))
    .toBe(societies.A.id);
  await page.waitForLoadState("networkidle");
  // chairA holds no role in the second unit: the server's refusal would undo the switch
  await page.route("**/api/v1/**", () => {});
  await page.evaluate(async () => {
    const load = (path: string) => import(/* @vite-ignore */ path);
    const { useAuthStore } = await load("/src/store/authStore.ts");
    useAuthStore.setState({
      fetchPermissions: async () => {
        await new Promise((resolve) => setTimeout(resolve, 100));
        return (window as any).allowed === true;
      },
    });
  });
  const switchTo = (id: string, allowed: boolean) =>
    page.evaluate(
      async ([id, allowed]) => {
        const load = (path: string) => import(/* @vite-ignore */ path);
        const { showUnit } = await load("/src/lib/showUnit.ts");
        const { useSocietyStore } = await load("/src/store/societyStore.ts");
        const { societies } = useSocietyStore.getState();
        if (!societies.some((s: any) => s.id === id))
          useSocietyStore.setState({
            societies: [...societies, { id, name: "Two", shortName: "Two" }],
          });
        (window as any).allowed = allowed;
        await showUnit(id).catch(() => {});
      },
      [id, allowed] as const,
    );
  await switchTo(societies.B.id, false);
  await page.waitForTimeout(300);
  expect(page.url()).toContain(address);
  await switchTo(societies.B.id, true);
  await expect(page).toHaveURL(/\/events$/);
});
