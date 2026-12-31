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
      const { more, ...kinds } = found;
      assert.equal(Object.values(kinds).flat().length, 0, q);
      assert.ok(
        Object.values(more).every((v) => !v),
        q,
      );
    }
  });
});

describe("society overview", () => {
  test("needs a sign-in", async () => {
    await get(null, "/dashboard/societies", 401);
  });

  test("an administrator sees every unit's figures", async () => {
    const { of } = await overview("admin");
    const current = await get("admin", "/dashboard/societies?term=current");
    for (const id of [A, B]) {
      const row = of(id);
      assert.equal(row.eventsHeld, already[id].held + 2);
      assert.equal(row.reportsPending, already[id].pending + 2);
      // a budget is for one term, so all time has none
      assert.equal(row.budget, null);
      assert.equal(current.find((r) => r.id === id).budget, 1000);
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

const CHAT = "qvortexchat";
const chatIds = async (who, q = CHAT) =>
  (await find(who, q)).messages.map((m) => m.match).sort();
const day = (offset) => {
  const at = new Date(Date.now() + 5.5 * 3600 * 1000 + offset * 86400000);
  return new Date(at.toISOString().slice(0, 10));
};

describe("chat messages in search", () => {
  before(async () => {
    await withDatabase(target, async (prisma) => {
      const { channels, conversation } = target.ready.fixtures;
      const say = (data) =>
        prisma.message.create({ data: { body: data.plainText, ...data } });
      for (const [key, societyId] of [
        ["A", A],
        ["B", B],
      ]) {
        const author = key === "A" ? users.chairA.id : users.chairB.id;
        const channel =
          channels[key] ??
          (await prisma.channel.findFirst({ where: { societyId } })) ??
          (await prisma.channel.create({
            data: { societyId, name: `search-${key}` },
          }));
        const first = await say({
          societyId,
          channelId: channel.id,
          authorId: author,
          plainText: `${CHAT} channel ${key}`,
        });
        await say({
          societyId,
          channelId: channel.id,
          authorId: author,
          parentMessageId: first.id,
          plainText: `${CHAT} reply ${key}`,
        });
      }
      await say({
        societyId: A,
        conversationId: conversation.id,
        authorId: users.chairA.id,
        plainText: `${CHAT} direct`,
      });
    });
  });

  const channelA = [`${CHAT} channel A`, `${CHAT} reply A`];
  const channelB = [`${CHAT} channel B`, `${CHAT} reply B`];
  const direct = `${CHAT} direct`;

  test("the two people of a conversation find it, with their unit's channels", async () => {
    for (const who of ["chairA", "memberA"])
      assert.deepEqual(await chatIds(who), [...channelA, direct].sort(), who);
  });

  test("another unit finds neither the channel nor the conversation", async () => {
    assert.deepEqual(await chatIds("chairB"), channelB);
  });

  test("an administrator finds every channel but not other people's conversation", async () => {
    assert.deepEqual(await chatIds("admin"), [...channelA, ...channelB].sort());
  });

  test("someone with no role finds nothing", async () => {
    assert.deepEqual(await chatIds("loner"), []);
  });

  test("a result says where it was said and by whom", async () => {
    const { messages } = await find("memberA", `${CHAT} direct`);
    assert.equal(
      messages[0].conversationId,
      target.ready.fixtures.conversation.id,
    );
    assert.equal(messages[0].place, "Integration Chair A");
    assert.equal(messages[0].author, "Integration Chair A");
  });
});

describe("projects, one kind, and excerpts", () => {
  before(async () => {
    await withDatabase(target, async (prisma) => {
      for (const [societyId, key] of [
        [A, "A"],
        [B, "B"],
      ])
        for (let i = 0; i < (key === "A" ? 7 : 1); i += 1)
          await prisma.project.create({
            data: {
              societyId,
              title: `qprojx ${key} ${i}`,
              category: "TECHNICAL_PROJECT",
              sanctioningBody: "IEEE",
              amountSanctioned: "1",
              startDate: new Date("2026-01-01"),
              description: `${"filler ".repeat(20)}needleword ${key} <b>bold</b>`,
            },
          });
    });
  });

  test("projects follow the projects page: own unit, or every unit for administrators", async () => {
    const own = await find("chairA", "qprojx");
    assert.equal(own.projects.length, 5);
    assert.equal(own.more.projects, true);
    assert.ok(own.projects.every((p) => p.title.startsWith("qprojx A")));
    const other = await find("chairB", "qprojx");
    assert.deepEqual(titles(other.projects), ["qprojx B 0"]);
    assert.equal(other.more.projects, false);
    assert.equal((await find("loner", "qprojx")).projects.length, 0);
  });

  test("the excerpt shows the matched words without markup", async () => {
    const { projects } = await find("chairB", "needleword");
    assert.match(projects[0].match, /^….*needleword B bold$/);
  });

  test("asking for one kind returns more of it and nothing else", async () => {
    const found = await get("chairA", "/search?q=qprojx&type=projects");
    assert.equal(found.projects.length, 7);
    assert.equal(found.more.projects, false);
    assert.equal(found.events.length, 0);
    const two = await get("chairA", "/search?q=qprojx&type=projects&limit=2");
    assert.equal(two.projects.length, 2);
    assert.equal(two.more.projects, true);
  });

  test("an unknown kind or a silly limit is ignored", async () => {
    for (const q of [
      "type=users",
      "type=projects&limit=-4",
      "type=__proto__",
    ]) {
      const found = await get("chairA", `/search?q=qprojx&${q}`);
      assert.ok(found.projects.length >= 5, q);
    }
  });
});

describe("dashboard terms, overdue tasks and the lists behind the figures", () => {
  before(async () => {
    await withDatabase(target, async (prisma) => {
      // one term long past, and tasks around today's boundary
      await prisma.event.create({
        data: {
          societyId: A,
          title: "qterm old event",
          date: new Date("2019-05-31"),
          eventType: "Workshop",
          status: "COMPLETED",
          participants: 1,
          description: "d",
        },
      });
      await prisma.transaction.create({
        data: {
          societyId: A,
          amount: "7.00",
          type: "EXPENSE",
          approvalStatus: "APPROVED",
          category: "c",
          description: "d",
          date: new Date("2018-06-01"),
        },
      });
      await prisma.societyTerm.create({
        data: {
          societyId: A,
          academicYear: "2018-2019",
          allocatedBudget: "55",
        },
      });
      const open = await prisma.taskStatusDef.findFirst({
        where: { societyId: A, category: "open" },
      });
      const done = await prisma.taskStatusDef.create({
        data: { societyId: A, name: "qdone", category: "done", position: 9 },
      });
      for (const [title, statusId, dueDate, isPrivate] of [
        ["qdue late", open.id, day(-1), false],
        ["qdue today", open.id, day(0), false],
        ["qdue finished", done.id, day(-3), false],
        ["qdue private", open.id, day(-3), true],
      ])
        await prisma.task.create({
          data: {
            societyId: A,
            statusId,
            title,
            dueDate,
            isPrivate,
            createdById: users.chairA.id,
          },
        });
    });
  });

  test("a term limits events, money and budget to that year", async () => {
    const { of } = await overview("admin");
    const res = await session.request(
      "admin",
      "GET",
      "/dashboard/societies?term=2018",
    );
    assert.equal(res.status, 200);
    const row = res.body.data.find((r) => r.id === A);
    assert.equal(res.body.meta.term, 2018);
    assert.ok(res.body.meta.terms.includes(2018));
    assert.equal(row.eventsHeld, 1, "31 May 2019 is still the 2018 term");
    assert.equal(row.spent, 7);
    assert.equal(row.budget, 55);
    // what is outstanding does not depend on the term
    assert.equal(row.overdueTasks, of(A).overdueTasks);
    assert.equal(row.reportsPending, of(A).reportsPending);
  });

  test("a term that is not a year means all time", async () => {
    for (const q of ["term=abc", "term=1"]) {
      const res = await session.request(
        "admin",
        "GET",
        `/dashboard/societies?${q}`,
      );
      assert.equal(res.status, 200, q);
      const row = res.body.data.find((r) => r.id === A);
      assert.equal(row.budget, null, q);
      assert.equal(typeof row.spent, "number", q);
    }
  });

  test("overdue counts open, shared tasks due before today", async () => {
    const { of } = await overview("chairA");
    assert.equal(of(A).overdueTasks, 1);
    const listed = await get("chairA", `/tasks?societyId=${A}&overdue=true`);
    assert.deepEqual(titles(listed.tasks ?? listed), ["qdue late"]);
  });

  test("the events behind the figure are the ones counted", async () => {
    const { of } = await overview("chairA");
    const held = await get(
      "chairA",
      `/events?societyId=${A}&held=true&limit=100`,
    );
    const rows = held.events ?? held;
    assert.equal(rows.length, of(A).eventsHeld);
    const term = await get(
      "chairA",
      `/events?societyId=${A}&held=true&term=2018`,
    );
    assert.deepEqual(titles(term.events ?? term), ["qterm old event"]);
  });

  test("a term narrows a date range and upcoming, not replaces them", async () => {
    const q = `/events?societyId=${A}&term=2018`;
    const inside = await get("chairA", `${q}&startDate=2019-01-01`);
    assert.deepEqual(titles(inside.events ?? inside), ["qterm old event"]);
    for (const extra of ["startDate=2019-06-01", "upcoming=true"]) {
      const none = await get("chairA", `${q}&${extra}`);
      assert.deepEqual(titles(none.events ?? none), [], extra);
    }
  });

  test("a term budget written with a short end year counts", async () => {
    await withDatabase(target, (prisma) =>
      prisma.societyTerm.create({
        data: {
          societyId: B,
          academicYear: "2018-19",
          allocatedBudget: "66",
        },
      }),
    );
    const rows = await get("admin", "/dashboard/societies?term=2018");
    assert.equal(rows.find((r) => r.id === B).budget, 66);
  });

  test("the long form of a year wins over the short one", async () => {
    // "2018-19" sorts before "2018-2019", which already holds 55
    await withDatabase(target, (prisma) =>
      prisma.societyTerm.create({
        data: {
          societyId: A,
          academicYear: "2018-19",
          allocatedBudget: "11",
        },
      }),
    );
    const rows = await get("admin", "/dashboard/societies?term=2018");
    assert.equal(rows.find((r) => r.id === A).budget, 55);
  });

  test("rich text is found by the characters that were typed", async () => {
    await withDatabase(target, (prisma) =>
      prisma.note.create({
        data: {
          societyId: A,
          authorId: users.chairA.id,
          title: "qamp note",
          content: "<p>qlab R&amp;D &lt;draft&gt;</p>",
          isPublic: true,
        },
      }),
    );
    for (const q of ["qlab R&D", "D <draft>"]) {
      const found = await find("chairA", q);
      assert.ok(JSON.stringify(found).includes("qamp note"), q);
    }
  });

  test("the reports behind the figure are the ones counted", async () => {
    const { of } = await overview("chairA");
    const res = await get("chairA", "/reports?status=SUBMITTED&limit=100");
    const rows = res.reports ?? res;
    assert.equal(rows.length, of(A).reportsPending);
  });
});
