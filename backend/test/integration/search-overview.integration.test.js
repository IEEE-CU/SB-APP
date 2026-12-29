"use strict";

// GET /search and GET /dashboard/societies: each shows only what the caller could already
// see on the page the thing lives on.

const { test, describe, before } = require("node:test");
const assert = require("node:assert/strict");

const { requireHarnessTarget, withDatabase } = require("./helpers/target");
const { createSession } = require("./helpers/session");

const target = requireHarnessTarget();
const session = createSession(target);
const { users, societies } = target.ready.fixtures;
const A = societies.A.id;
const B = societies.B.id;

const WORD = "zyxquartz";

const get = async (who, route, status = 200) => {
  const res = await session.request(who, "GET", route);
  assert.equal(res.status, status, res.text.slice(0, 300));
  return res.body.data;
};
const find = (who, q = WORD) => get(who, `/search?q=${encodeURIComponent(q)}`);
const titles = (rows) => rows.map((r) => r.title).sort();
const overview = async (who) => {
  const rows = await get(who, "/dashboard/societies");
  return { rows, of: (id) => rows.find((r) => r.id === id) };
};

const already = {};

before(async () => {
  await withDatabase(target, async (prisma) => {
    for (const societyId of [A, B])
      already[societyId] = {
        held: await prisma.event.count({
          where: { societyId, status: { in: ["COMPLETED", "ARCHIVED"] } },
        }),
        pending: await prisma.projectReport.count({
          where: { societyId, status: "SUBMITTED" },
        }),
        spent: Number(
          (
            await prisma.transaction.aggregate({
              where: { societyId, type: "EXPENSE", approvalStatus: "APPROVED" },
              _sum: { amount: true },
            })
          )._sum.amount ?? 0,
        ),
      };
    for (const [societyId, unit] of [
      [A, "A"],
      [B, "B"],
    ]) {
      const by = societyId === A ? users.chairA.id : users.chairB.id;
      for (const status of ["COMPLETED", "ARCHIVED", "DRAFT"])
        await prisma.event.create({
          data: {
            societyId,
            title: `${WORD} event ${unit} ${status}`,
            date: new Date("2026-01-05"),
            eventType: "Workshop",
            status,
            participants: 1,
            description: "d",
          },
        });
      for (const status of ["SUBMITTED", "SUBMITTED", "APPROVED"])
        await prisma.projectReport.create({
          data: {
            societyId,
            title: `${WORD} report ${unit}`,
            description: "d",
            status,
          },
        });
      for (const [amount, type, approvalStatus] of [
        ["100.50", "EXPENSE", "APPROVED"],
        ["40.00", "EXPENSE", "PENDING"],
        ["900.00", "INCOME", "APPROVED"],
      ])
        await prisma.transaction.create({
          data: {
            societyId,
            amount,
            type,
            approvalStatus,
            category: "c",
            description: "d",
          },
        });
      await prisma.society.update({
        where: { id: societyId },
        data: { budget: "1000" },
      });
      for (const [title, isPublic] of [
        ["public note", true],
        ["private note", false],
      ])
        await prisma.note.create({
          data: {
            societyId,
            authorId: by,
            title: `${WORD} ${title} ${unit}`,
            isPublic,
          },
        });
      await prisma.announcement.create({
        data: {
          societyId,
          title: `${WORD} announcement ${unit}`,
          message: "m",
          senderName: "s",
          targetAudience: "SOCIETY",
        },
      });
      const status = await prisma.taskStatusDef.findFirst({
        where: { societyId },
      });
      const statusId =
        status?.id ??
        (
          await prisma.taskStatusDef.create({
            data: { societyId, name: "To do", category: "open", position: 0 },
          })
        ).id;
      for (const isPrivate of [false, true])
        await prisma.task.create({
          data: {
            societyId,
            statusId,
            title: `${WORD} ${isPrivate ? "private" : "shared"} task ${unit}`,
            isPrivate,
            createdById: by,
          },
        });
    }
  });
});

describe("search", () => {
  test("needs a sign-in", async () => {
    await get(null, `/search?q=${WORD}`, 401);
  });

  test("an office bearer finds only their own unit's things", async () => {
    const found = await find("chairA");
    assert.equal(found.events.length, 3);
    assert.ok(found.events.every((e) => e.title.includes(" A ")));
    assert.deepEqual(titles(found.tasks), [
      `${WORD} private task A`,
      `${WORD} shared task A`,
    ]);
    const docs = titles(found.documents);
    assert.ok(docs.includes(`${WORD} private note A`), "their own note");
    assert.ok(
      docs.every((t) => t.endsWith(" A")),
      docs.join(),
    );
  });

  test("another member of the unit finds no private task or note", async () => {
    const found = await find("memberA");
    assert.deepEqual(titles(found.tasks), [`${WORD} shared task A`]);
    const docs = titles(found.documents);
    assert.ok(
      docs.every((t) => !t.includes("private")),
      docs.join(),
    );
    assert.ok(
      docs.every((t) => t.endsWith(" A")),
      docs.join(),
    );
  });

  test("an administrator finds every unit, but no one else's private task", async () => {
    const found = await find("admin");
    assert.ok(found.events.some((e) => e.title.includes(" B ")));
    assert.ok(found.tasks.every((t) => !t.isPrivate));
    assert.ok(found.documents.some((d) => d.title.endsWith(" B")));
  });

  test("people: own unit by name for others, any account for administrators", async () => {
    const own = await find("chairA", users.memberA.name ?? "member");
    assert.ok(own.people.some((p) => p.id === users.memberA.id));
    assert.ok(own.people.every((p) => p.detail === ""));
    const other = await find("chairA", users.chairB.name ?? "chair");
    assert.ok(!other.people.some((p) => p.id === users.chairB.id));
    const admin = await find("admin", users.chairB.email);
    assert.deepEqual(
      admin.people.map((p) => p.id),
      [users.chairB.id],
    );
  });

  test("short or long queries find nothing; wildcards are literal", async () => {
    for (const q of ["z", "  ", "a".repeat(101), "%%", "__"]) {
      const found = await find("admin", q);
      assert.equal(Object.values(found).flat().length, 0, q);
    }
  });
});

describe("society overview", () => {
  test("needs a sign-in", async () => {
    await get(null, "/dashboard/societies", 401);
  });

  test("an administrator sees every unit's figures", async () => {
    const { of } = await overview("admin");
    for (const id of [A, B]) {
      const row = of(id);
      assert.equal(row.eventsHeld, already[id].held + 2);
      assert.equal(row.reportsPending, already[id].pending + 2);
      assert.equal(row.budget, 1000);
      assert.equal(row.spent, already[id].spent + 100.5);
    }
  });

  test("an office bearer sees their own unit only", async () => {
    const { rows, of } = await overview("chairA");
    assert.deepEqual(
      rows.map((r) => r.id),
      [A],
    );
    assert.equal(of(A).eventsHeld, already[A].held + 2);
  });

  test("a figure the caller may not read is null, not zero", async () => {
    const { of } = await overview("memberA");
    assert.equal(of(A).budget, null);
    assert.equal(of(A).spent, null);
  });
});
