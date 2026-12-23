import { expect, test } from "@playwright/test";
import { target, signIn, TEST_PASSWORD, USERS, withDatabase } from "./support";

test("upcoming events start with the next one and leave out what is over", async ({
  page,
}) => {
  // Forms store a day as midnight UTC.
  const day = (days: number) =>
    new Date(
      `${new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10)}T00:00:00Z`,
    );
  const event = (title: string, days: number, status = "PUBLISHED") => ({
    title,
    status,
    societyId: target.ready.fixtures.societies.A.id,
    date: day(days),
    eventType: "Workshop",
    participants: 1,
    description: "x",
  });
  await withDatabase(target, (prisma: any) =>
    prisma.event.createMany({
      data: [
        ...Array.from({ length: 7 }, (_, i) => event(`Later ${i + 1}`, 10 + i)),
        event("Next one", 2),
        event("Long over", -9),
        event("Called off", 3, "CANCELLED"),
      ],
    }),
  );
  await signIn(page, USERS.chairA.email, TEST_PASSWORD);
  const box = page
    .locator("section")
    .filter({ has: page.getByRole("heading", { name: "Upcoming events" }) });
  await expect(box.getByRole("button", { name: /Next one/ })).toBeVisible();
  const rows = await box.locator("button p.font-medium").allInnerTexts();
  expect(rows).toHaveLength(6);
  for (const hidden of ["Later 7", "Long over", "Called off"])
    expect(rows).not.toContain(hidden);
  expect(rows.indexOf("Next one")).toBeLessThan(rows.indexOf("Later 1"));
});
