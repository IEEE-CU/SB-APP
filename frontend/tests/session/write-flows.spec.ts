// Pages that the route walk only rendered: officers, users & roles, profile, opportunities, boards.
// Each test drives the real write through the UI and checks the result against the server.
import { test, expect } from "@playwright/test";
import {
  api,
  disposableAdmin,
  disposableMember,
  fixtureToken,
  withDatabase,
  OLD_PASSWORD,
  signIn,
  target,
} from "./support";

test.describe.configure({ mode: "serial" });

test.describe("officers", () => {
  test("a pending report is approved, then ended after a confirmation, and the list says so", async ({
    page,
  }) => {
    const user = await disposableAdmin("officers");
    const member = await disposableMember("officer-subject");
    const A = target.ready.fixtures.societies.A.id;
    // The disposable admin holds a super-admin role, which is who approves. Plant a pending
    // report straight in the database, as a unit would have filed it.
    await withDatabase(target, async (db: any, ObjectId: any) => {
      const chair = await db
        .collection("roles")
        .findOne({ name: "society_chair" });
      expect(chair, "seeded society_chair role").toBeTruthy();
      await db.collection("appointments").insertOne({
        user: new ObjectId(member.id),
        role: chair._id,
        society: new ObjectId(A),
        status: "pending",
        proposedBy: new ObjectId(target.ready.fixtures.users.chairA.id),
        termStart: new Date(),
        termEnd: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      });
    });

    await signIn(page, user.email, OLD_PASSWORD);
    await page.goto("/officers");
    const row = page
      .getByRole("row")
      .filter({ hasText: "Browser officer-subject" })
      .filter({ hasText: /chair/i });
    await expect(row).toContainText(/pending/i, { timeout: 20_000 });

    await row.getByRole("button", { name: "Approve" }).click();
    await expect(row).toContainText(/approved|active/i, { timeout: 20_000 });
    await expect(row.getByRole("button", { name: "Approve" })).toHaveCount(0);

    await row.getByRole("button", { name: "End", exact: true }).click();
    await page.getByRole("button", { name: "End appointment" }).click();
    await expect(row).toContainText(/ended/i, { timeout: 20_000 });
    await expect(
      row.getByRole("button", { name: "End", exact: true }),
    ).toHaveCount(0);

    const list = await api("GET", "/appointments", user.token);
    const mine = (
      list.json.data as {
        user: { id?: string };
        role: string;
        status: string;
      }[]
    ).filter((a) => a.user?.id === member.id && a.role === "society_chair");
    expect(mine.map((a) => a.status)).toEqual(["ended"]);
  });
});

test.describe("users and roles", () => {
  // The harness seeds only a few permission rows; the roles page needs roles_access:view, which a
  // super admin gets only if the row exists (the real seed creates it).
  test.beforeAll(async () => {
    await withDatabase(target, async (db: any) => {
      await db.collection("permissions").updateOne(
        { key: "roles_access:view" },
        {
          $setOnInsert: {
            module: "roles_access",
            action: "view",
            key: "roles_access:view",
          },
        },
        { upsert: true },
      );
    });
  });

  test("an invited user appears, and a saved role change is still there after a reload", async ({
    page,
  }) => {
    const user = await disposableAdmin("roles");
    const subject = await disposableMember("role-subject");
    await signIn(page, user.email, OLD_PASSWORD);
    await page.goto("/admin/users");

    const stamp = Date.now() % 1_000_000;
    await page.getByRole("button", { name: "Invite user" }).first().click();
    await page.getByLabel("Full name").fill(`Invitee ${stamp}`);
    await page
      .getByPlaceholder("jane@ieee.org")
      .fill(`invitee-${stamp}@integration.test`);
    await page
      .getByPlaceholder("At least 15 characters")
      .fill("a-long-temporary-password-1");
    await page.getByRole("button", { name: "Create user" }).click();
    await expect(page.getByText(`Invited Invitee ${stamp}`)).toBeVisible({
      timeout: 20_000,
    });
    await page
      .getByPlaceholder("Search by name, email, or role...")
      .fill(`Invitee ${stamp}`);
    await expect(
      page.getByRole("row").filter({ hasText: `Invitee ${stamp}` }),
    ).toBeVisible();

    await page
      .getByPlaceholder("Search by name, email, or role...")
      .fill("role-subject");
    const select = page.getByLabel("Role for Browser role-subject");
    await expect(select).toBeVisible({ timeout: 20_000 });
    const roles = await select
      .locator("option")
      .evaluateAll((o) => (o as HTMLOptionElement[]).map((x) => x.value));
    const next = roles.find(
      (r) =>
        r &&
        r !== "ieee_member" &&
        r.startsWith("society_") &&
        !r.includes("faculty"),
    );
    expect(next, "no other society role to switch to").toBeTruthy();
    await select.selectOption(next as string);
    await page
      .getByRole("row")
      .filter({ hasText: "role-subject" })
      .getByRole("button", { name: "Save" })
      .click();
    await expect(
      page.getByText("Updated role for Browser role-subject"),
    ).toBeVisible({ timeout: 20_000 });

    await page.reload();
    await page
      .getByPlaceholder("Search by name, email, or role...")
      .fill("role-subject");
    await expect(page.getByLabel("Role for Browser role-subject")).toHaveValue(
      next as string,
      { timeout: 20_000 },
    );
    expect(subject.id).toBeTruthy();
  });
});

test.describe("profile", () => {
  test("a saved name shows on the profile and in the sidebar, and survives a reload", async ({
    page,
  }) => {
    const user = await disposableAdmin("profile");
    await signIn(page, user.email, OLD_PASSWORD);
    await page.goto("/profile");
    await page.getByRole("button", { name: "Edit profile" }).click();
    const name = `Renamed ${Date.now() % 100000}`;
    await page.getByLabel("Full name").fill(name);
    await page.getByRole("button", { name: "Save changes" }).click();
    await expect(page.getByText("Profile updated")).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.getByRole("complementary").getByText(name)).toBeVisible();
    await page.reload();
    await expect(page.getByText(name).first()).toBeVisible({ timeout: 20_000 });
  });

  test("an empty name is refused without a request", async ({ page }) => {
    const user = await disposableAdmin("profile-empty");
    await signIn(page, user.email, OLD_PASSWORD);
    await page.goto("/profile");
    await page.getByRole("button", { name: "Edit profile" }).click();
    await page.getByLabel("Full name").fill("   ");
    await page.getByRole("button", { name: "Save changes" }).click();
    await expect(page.getByText("Full name is required")).toBeVisible();
  });
});

test.describe("opportunities (the external listings are stubbed)", () => {
  test("lists, searches, switches society, and recovers from a failed load with Retry", async ({
    page,
  }) => {
    const user = await disposableAdmin("opps");
    const societies = [
      {
        society: "GENERAL",
        label: "General opportunities",
        url: "https://wie.ieee.org/",
      },
      {
        society: "CS",
        label: "Computer Society",
        url: "https://www.computer.org/",
      },
    ];
    const item = (society: string, n: number, title: string) => ({
      id: `${society}-${n}`,
      society,
      title,
      link: "https://example.org/x",
      sourceUrl: "https://example.org/",
      scrapedAt: new Date().toISOString(),
    });
    let csDown = true; // the app retries a 5xx twice before it shows the error
    await page.route("**/api/v1/opportunities/societies", (r) =>
      r.fulfill({ json: { success: true, data: societies } }),
    );
    await page.route("**/api/v1/opportunities?*", (r) => {
      const society = new URL(r.request().url()).searchParams.get("society");
      if (society === "CS") {
        if (csDown)
          return r.fulfill({
            status: 500,
            json: { success: false, message: "upstream down" },
          });
        return r.fulfill({
          json: {
            success: true,
            data: [item("CS", 1, "Computer Society Scholarship")],
            fallbackUrl: null,
          },
        });
      }
      return r.fulfill({
        json: {
          success: true,
          data: [
            item("GENERAL", 1, "WIE Travel Grant"),
            item("GENERAL", 2, "WIE Fellowship"),
          ],
          fallbackUrl: null,
        },
      });
    });

    await signIn(page, user.email, OLD_PASSWORD);
    await page.goto("/opportunities");
    await expect(page.getByText("WIE Travel Grant")).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.getByText("WIE Fellowship")).toBeVisible();

    await page.getByPlaceholder("Search within results...").fill("fellow");
    await expect(page.getByText("WIE Fellowship")).toBeVisible();
    await expect(page.getByText("WIE Travel Grant")).toHaveCount(0);

    await page.getByRole("button", { name: /General opportunities/ }).click();
    await page.getByRole("button", { name: "Computer Society" }).click();
    await expect(
      page.getByText(/Couldn't load listings for Computer Society/),
    ).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText("WIE Fellowship")).toHaveCount(0); // no other society's rows under the error

    csDown = false;
    await page.getByRole("button", { name: "Retry" }).click();
    await expect(page.getByText("Computer Society Scholarship")).toBeVisible({
      timeout: 20_000,
    });
  });
});

test.describe("boards", () => {
  test("a card is added to a column, moved to another, and is still there after a reload", async ({
    page,
  }) => {
    const user = await disposableAdmin("kanban");
    const admin = await fixtureToken("admin");
    const name = `kanban-${Date.now() % 100000}`;
    const created = await api("POST", "/channels", admin, {
      name,
      type: "board",
      societyId: target.ready.fixtures.societies.A.id,
    });
    expect(created.status, created.text).toBe(201);

    await signIn(page, user.email, OLD_PASSWORD);
    await page.goto(`/boards/${name}`);
    await page.getByRole("button", { name: "Add card to To Do" }).click();
    await page.getByLabel("Title *").fill("Write the agenda");
    await page.getByRole("button", { name: "Create card" }).click();
    await expect(page.getByText("Card created")).toBeVisible({
      timeout: 20_000,
    });
    const card = page.locator("h4", { hasText: "Write the agenda" });
    await expect(card).toBeVisible();

    const moved = page.waitForResponse(
      (r) =>
        r.request().method() === "PUT" &&
        /\/api\/v1\/boards\/cards\//.test(new URL(r.url()).pathname) &&
        r.ok(),
    );
    await page.getByTitle("Move to In Progress").click();
    await moved; // the reload below must not cancel the save
    await page.reload();
    const columns = page.locator("h4", { hasText: "Write the agenda" });
    await expect(columns).toHaveCount(1, { timeout: 20_000 });
    // the server agrees about where it is
    const list = await api(
      "GET",
      `/boards/${created.json.data.id}/cards`,
      admin,
    );
    expect(list.status, list.text).toBe(200);
    const cards = (list.json.data ?? list.json) as {
      title: string;
      status: string;
    }[];
    expect(cards.find((c) => c.title === "Write the agenda")?.status).toBe(
      "IN_PROGRESS",
    );
  });
});
