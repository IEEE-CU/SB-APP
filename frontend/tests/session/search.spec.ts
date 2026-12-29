import { expect, test, type Page } from "@playwright/test";
import { target, signIn, TEST_PASSWORD, USERS, withDatabase } from "./support";

const WORD = "qvortex";
const { users, societies } = target.ready.fixtures;

const searchFor = async (page: Page, text: string) => {
  await page.keyboard.press("Control+k");
  await page.getByRole("combobox").fill(text);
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
  const options = page.getByRole("option");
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
  await page.getByRole("combobox").fill(`${WORD} Alpha`);
  await page.getByRole("option", { name: /Alpha event/ }).click();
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
  await expect(page.getByRole("option").first()).toBeVisible();
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
});
