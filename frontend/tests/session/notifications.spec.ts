// The bell in the header: live badge, opening a notification, reading in another tab, and
// catching up after the connection was down.
import { test, expect, type Page, type Route } from "@playwright/test";
import {
  api,
  fixtureToken,
  signIn,
  target,
  TEST_PASSWORD,
  USERS,
  watchWire,
  withDatabase,
} from "./support";

const bell = (page: Page, unread: number) =>
  page.getByRole("button", {
    name: unread ? `Notifications, ${unread} unread` : "Notifications",
    exact: true,
  });

async function announce(title: string) {
  const res = await api("POST", "/announcements", await fixtureToken("admin"), {
    title,
    message: "Body",
    targetAudience: "SOCIETY",
    societyId: target.ready.fixtures.societies.A.id,
  });
  expect(res.status, res.text).toBe(201);
}

test("a notification arrives live, opens its page, and is read in every tab", async ({
  page,
  context,
}) => {
  await signIn(page, USERS.memberA.email, TEST_PASSWORD);
  await expect(bell(page, 0)).toBeVisible();
  const other = await context.newPage();
  await other.goto("/tasks");
  await expect(bell(other, 0)).toBeVisible();
  await page.waitForLoadState("networkidle");
  await other.waitForLoadState("networkidle");

  await announce("Live one");
  await announce("Live two");
  await expect(bell(page, 2)).toBeVisible();
  await expect(bell(other, 2)).toBeVisible();

  await bell(page, 2).click();
  const panel = page.getByRole("region", { name: "Notifications" });
  await expect(panel.getByRole("listitem")).toHaveCount(2);
  await expect(panel.getByRole("listitem").first()).toContainText("Live two");
  await page.keyboard.press("Escape");
  await expect(panel).toBeHidden();

  await bell(page, 2).click();
  await panel.getByRole("button", { name: /Live one/ }).click();
  await expect(page).toHaveURL(/\/announcements\/[0-9a-f-]{36}$/);
  await expect(page.getByText("Live one").first()).toBeVisible();
  await expect(panel).toBeHidden();
  await expect(bell(page, 1)).toBeVisible();
  await expect(bell(other, 1)).toBeVisible();

  await bell(other, 1).click();
  await other.getByRole("button", { name: "Mark all as read" }).click();
  await expect(bell(other, 0)).toBeVisible();
  await expect(bell(page, 0)).toBeVisible();
  await page.reload();
  await expect(bell(page, 0)).toBeVisible();
});

test("a notification sent while offline is there after reconnecting", async ({
  page,
  context,
}) => {
  const wire = await watchWire(page);
  await signIn(page, USERS.chairA.email, TEST_PASSWORD);
  await page.waitForLoadState("networkidle");
  const before = Number(
    (
      (await page
        .getByRole("button", { name: /^Notifications/ })
        .getAttribute("aria-label")) ?? ""
    ).match(/\d+/)?.[0] ?? 0,
  );
  await expect.poll(() => wire.sockets.length).toBeGreaterThan(0);
  await context.setOffline(true);
  // The socket is really gone before the announcement is made, so no live event can arrive.
  await expect
    .poll(() => wire.sockets.at(-1)?.closed, { timeout: 20_000 })
    .toBe(true);
  await announce("While offline");
  await context.setOffline(false);
  await expect(bell(page, before + 1)).toBeVisible({ timeout: 20_000 });
});

test("the page marks and deletes many at once, across pages", async ({
  page,
}) => {
  const { users } = target.ready.fixtures;
  await withDatabase(target, async (prisma: any) => {
    await prisma.notification.deleteMany();
    await prisma.notification.createMany({
      data: Array.from({ length: 25 }, (_, i) => ({
        userId: users.memberA.id,
        type: i < 5 ? "reply" : "event",
        title: `Note ${i + 1}`,
        message: "m",
        createdAt: new Date(Date.now() - (i + 1) * 60_000),
      })),
    });
  });
  await signIn(page, USERS.memberA.email, TEST_PASSWORD);
  await bell(page, 25).click();
  await page.getByRole("link", { name: "See all notifications" }).click();
  await expect(page).toHaveURL(/\/notifications$/);
  const items = page
    .getByRole("list", { name: "Notifications" })
    .getByRole("listitem");
  await expect(items).toHaveCount(20);

  await page.getByRole("checkbox", { name: /Note 1:/ }).check();
  await page.getByRole("checkbox", { name: /Note 2:/ }).check();
  await page.getByRole("button", { name: "Mark as read", exact: true }).click();
  await expect(bell(page, 23)).toBeVisible();

  await page.getByLabel("Type").selectOption("reply");
  await expect(items).toHaveCount(5);
  await page.getByRole("checkbox", { name: "Select all" }).check();
  await page.getByRole("button", { name: "Delete" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("Delete 5 notifications?");
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(items).toHaveCount(5);
  await page.getByRole("button", { name: "Delete" }).click();
  await dialog.getByRole("button", { name: "Delete" }).click();
  await expect(
    page.getByText("No notifications match your filters"),
  ).toBeVisible();

  // The rest, including what is on no page yet: 20 left, so make it more than one page.
  await announce("One more");
  await page.getByLabel("Type").selectOption("");
  await expect(items).toHaveCount(20);
  await page.getByRole("checkbox", { name: "Select all" }).check();
  await page.getByRole("button", { name: "Select all 21" }).click();
  // Something arrives while all are selected: it is not part of the selection.
  await announce("Arrived late");
  await expect(
    page.getByRole("checkbox", { name: /Arrived late/ }),
  ).not.toBeChecked();
  await expect(page.getByText("21 selected")).toBeVisible();
  await page.getByRole("button", { name: "Delete" }).click();
  await dialog.getByRole("button", { name: "Delete" }).click();
  await expect(items).toHaveCount(1);
  await page.getByRole("checkbox", { name: "Select all" }).check();
  await page.getByRole("button", { name: "Delete" }).click();
  await dialog.getByRole("button", { name: "Delete" }).click();
  await expect(page.getByText("You have no notifications")).toBeVisible();
  await expect(bell(page, 0)).toBeVisible();
});

test("a direct message opens its conversation, and is read while that is open", async ({
  page,
}) => {
  await withDatabase(target, (prisma: any) => prisma.notification.deleteMany());
  const { conversation } = target.ready.fixtures;
  const token = await fixtureToken("chairA");
  const send = async (body: string) =>
    expect(
      (
        await api("POST", `/conversations/${conversation.id}/messages`, token, {
          body,
        })
      ).status,
    ).toBe(201);

  await signIn(page, USERS.memberA.email, TEST_PASSWORD);
  await expect(bell(page, 0)).toBeVisible();
  await page.waitForLoadState("networkidle");
  await send("Hello there");
  await send("Are you coming?");

  // The page first opens a channel, and (in development) reads its lists twice. Slow answers
  // to either must not take the place of the conversation.
  let late = 0;
  const slowly = async (route: Route) => {
    const response = await route.fetch();
    await new Promise((resolve) => setTimeout(resolve, 1500));
    late += 1;
    await route.fulfill({ response });
  };
  let lists = 0;
  await page.route(/\/channels\/[^/]+\/messages/, slowly);
  await page.route(/\/conversations(\?|$)/, (route) =>
    (lists += 1) === 1 ? route.continue() : slowly(route),
  );
  await bell(page, 1).click();
  await page.getByRole("button", { name: /Message from/ }).click();
  await expect(page).toHaveURL(/\/community$/);
  await expect(page.getByText("Hello there")).toBeVisible();
  await expect.poll(() => late).toBeGreaterThanOrEqual(2);
  await page.waitForTimeout(300);
  await expect(page.getByText("Hello there")).toBeVisible();
  await expect(bell(page, 0)).toBeVisible();

  await send("Answer me");
  await expect(page.getByText("Answer me").first()).toBeVisible();
  await expect
    .poll(() =>
      withDatabase(target, (prisma: any) =>
        prisma.notification.count({ where: { isRead: false } }),
      ),
    )
    .toBe(0);
  await expect(bell(page, 0)).toBeVisible();

  // On a phone, back on the list the conversation is no longer on screen.
  await page.setViewportSize({ width: 390, height: 800 });
  await page.getByRole("button", { name: "Back to list" }).click();
  await send("Still there?");
  await expect(bell(page, 1)).toBeVisible();
  await page.waitForTimeout(1500);
  await expect(bell(page, 1)).toBeVisible();
});

test("on a phone the panel fits the screen", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await signIn(page, USERS.memberA.email, TEST_PASSWORD);
  await page.getByRole("button", { name: /^Notifications/ }).click();
  const box = await page
    .getByRole("region", { name: "Notifications" })
    .boundingBox();
  expect(box).toBeTruthy();
  expect(box!.x).toBeGreaterThanOrEqual(0);
  expect(box!.x + box!.width).toBeLessThanOrEqual(360);
});
