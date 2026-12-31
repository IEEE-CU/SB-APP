import { expect, test, type Page } from "@playwright/test";
import {
  disposableAdmin,
  disposableMember,
  OLD_PASSWORD,
  signIn,
  target,
  withDatabase,
} from "./support";

// a unit of its own, so no other spec loses its chair to this one
let unit = "";

const open = async (page: Page) => {
  await page.goto(`/societies/${unit}`);
  await page.getByRole("button", { name: "Handover", exact: true }).click();
};

test.beforeAll(async () => {
  unit = await withDatabase(target, async (prisma: any) => {
    const society = await prisma.society.create({
      data: {
        name: `Handover Unit ${Date.now()}`,
        shortName: `HO${String(Date.now()).slice(-6)}`,
        budget: 500,
      },
    });
    await prisma.role.upsert({
      where: { name: "society_chair" },
      update: {},
      create: {
        name: "society_chair",
        displayName: "Society Chair",
        level: "office_bearer",
        scope: "society",
      },
    });
    await prisma.societyTerm.create({
      data: { societyId: society.id, academicYear: "2020-2021" },
    });
    return String(society.id);
  });
});

test("the super admin hands a unit over from its page", async ({ page }) => {
  const admin = await disposableAdmin("handover");
  const successor = await disposableMember("successor", unit);
  await signIn(page, admin.email, OLD_PASSWORD);
  await open(page);

  const tick = page.getByRole("checkbox", { name: "Reports submitted" });
  // two ticks in quick succession must both be saved
  const second = page.getByRole("checkbox", { name: "Balance reconciled" });
  await tick.check();
  await second.check();
  await expect
    .poll(() =>
      withDatabase(target, (prisma: any) =>
        prisma.societyTerm.findFirst({
          where: { societyId: unit, academicYear: "2020-2021" },
          select: { reportsSubmitted: true, balanceReconciled: true },
        }),
      ),
    )
    .toEqual({ reportsSubmitted: true, balanceReconciled: true });
  await page.reload();
  await page.getByRole("button", { name: "Handover", exact: true }).click();
  await expect(tick).toBeChecked();
  await expect(second).toBeChecked();

  const form = page.getByRole("form", { name: "New term" });
  await form.getByRole("button", { name: "Review handover" }).click();
  await expect(form.getByRole("alert")).toHaveText("Choose the incoming chair");

  await form
    .getByRole("combobox", { name: "Incoming Society Chair" })
    .selectOption(successor.id);
  await form.getByRole("button", { name: "Review handover" }).click();
  await page.getByRole("button", { name: "Hand over", exact: true }).click();
  await expect(form.getByRole("alert")).toContainText("checklist");

  await form
    .getByRole("checkbox", { name: /checklist is not complete/ })
    .check();
  await form.getByRole("button", { name: "Review handover" }).click();
  await page.getByRole("button", { name: "Hand over", exact: true }).click();
  await expect(page.getByText(/1 appointed, 0 ended/)).toBeVisible();
  // the new term starts unticked
  await expect(tick).not.toBeChecked();
  await expect(second).not.toBeChecked();
  // the term the form offers next is the one after the term just opened
  const year = Number(
    (await page.getByRole("heading", { name: /closes$/ }).textContent())!.match(
      /\d{4}/,
    )![0],
  );
  await expect(form.getByLabel("Academic year")).toHaveValue(
    `${year + 1}-${year + 2}`,
  );
  await expect(
    form.getByText(/Browser successor · 0 open tasks/),
  ).toBeVisible();
});

test("a checklist that cannot be read says so and can be retried", async ({
  page,
}) => {
  const admin = await disposableAdmin("handoverretry");
  await signIn(page, admin.email, OLD_PASSWORD);
  let broken = true;
  await page.route(`**/societies/${unit}/terms*`, (route) =>
    broken
      ? route.fulfill({ status: 500, json: { success: false } })
      : route.continue(),
  );
  await open(page);

  const retry = page.getByRole("button", { name: "Retry" });
  await expect(retry).toBeVisible({ timeout: 15000 });
  broken = false;
  await retry.click();
  await expect(
    page.getByRole("checkbox", { name: "Assets handed over" }),
  ).toBeEnabled();
  await expect(retry).toHaveCount(0);

  // a saved box stays as saved when the reread after it fails
  broken = true;
  const saved = page.getByRole("checkbox", { name: "Reports submitted" });
  await saved.check();
  await expect(retry).toBeVisible({ timeout: 15000 });
  await expect(saved).toBeEnabled();
  await expect(saved).toBeChecked();
  broken = false;
  await retry.click();
  await expect(retry).toHaveCount(0);
  await expect(saved).toBeChecked();

  // a failed reread blocks a new handover and keeps what was filled in
  const notes = page.getByRole("textbox", { name: /notes/i });
  await notes.fill("Keys are in the office");
  let stale = true;
  await page.route(`**/societies/${unit}/handover*`, (route) =>
    stale
      ? route.fulfill({ status: 500, json: { success: false } })
      : route.continue(),
  );
  const send = page.getByRole("button", { name: "Review handover" });
  await page.getByRole("checkbox", { name: "Assets handed over" }).check();
  await expect(retry).toBeVisible({ timeout: 15000 });
  await expect(send).toBeDisabled();
  await expect(notes).toHaveValue("Keys are in the office");
  stale = false;
  await retry.click();
  await expect(send).toBeEnabled();
  await expect(notes).toHaveValue("Keys are in the office");
});

test("a member sees no handover tab", async ({ page }) => {
  const member = await disposableMember("nohandover", unit);
  await signIn(page, member.email, OLD_PASSWORD);
  await page.goto(`/societies/${unit}`);
  await expect(
    page.getByRole("button", { name: "Members", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Handover", exact: true }),
  ).toHaveCount(0);
});
