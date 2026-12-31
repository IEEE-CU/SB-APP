"use strict";

/**
 * Officer handover (GET/POST /societies/:id/handover, services/handover.js).
 *
 *   - only the unit's faculty advisor or the super admin may see or do it;
 *   - outgoing officers lose access at once, incoming ones gain it;
 *   - unfinished shared tasks move to the successor; finished and private ones stay;
 *   - the term, the office-bearer list and the audit trail record it, all or nothing.
 *
 * Needs a running harness: TEST_BASE_URL + TEST_READY_FILE (helpers/target.js).
 */

const { test, describe, before } = require("node:test");
const assert = require("node:assert/strict");

const { requireHarnessTarget, withDatabase } = require("./helpers/target");
const { createSession } = require("./helpers/session");
const { TEST_PASSWORD } = require("./helpers/fixtures");
const { currentTerm } = require("../../src/utils/term");

// relative to today: a handover may name next year at the latest
const YEAR = currentTerm();
const yearFrom = (offset) => `${YEAR + offset}-${YEAR + offset + 1}`;

const target = requireHarnessTarget();
const session = createSession(target);
const { users, societies } = target.ready.fixtures;
const A = societies.A.id;
const B = societies.B.id;

const db = (work) => withDatabase(target, work);
const RUN = Date.now();
const people = {};
const roles = {};
const tasks = {};

/** A request by one of this file's own accounts, logging in once each. */
async function as(who, method, route, body) {
  const person = people[who];
  if (!person) return session.request(who, method, route, { body });
  if (!person.token) {
    const res = await session.request(null, "POST", "/auth/login", {
      body: { email: person.email, password: TEST_PASSWORD },
    });
    assert.equal(res.status, 200, res.text.slice(0, 160));
    person.token = res.body.data.token;
  }
  return session.request(null, method, route, {
    body,
    headers: { Authorization: `Bearer ${person.token}` },
  });
}

async function expect(status, pending) {
  const res = await pending;
  assert.equal(res.status, status, res.text.slice(0, 300));
  return res.body;
}

const preview = (who, unit = A) =>
  as(who, "GET", `/societies/${unit}/handover`);
const handOver = (who, body, unit = A) =>
  as(who, "POST", `/societies/${unit}/handover`, body);

const liveRoles = (userId, societyId = A) =>
  db(async (prisma) =>
    (
      await prisma.appointment.findMany({
        where: { userId, societyId, status: "approved" },
        include: { role: true },
      })
    )
      .map((a) => a.role.name)
      .sort(),
  );
const assigneesOf = (taskId) =>
  db(async (prisma) =>
    (await prisma.taskAssignee.findMany({ where: { taskId } }))
      .map((a) => a.userId)
      .sort(),
  );
const state = () =>
  db(async (prisma) => ({
    appointments: await prisma.appointment.count(),
    ended: await prisma.appointment.count({ where: { status: "ended" } }),
    terms: await prisma.societyTerm.count(),
    bearers: await prisma.officeBearer.count(),
    audits: await prisma.auditLog.count({
      where: { action: "officer_handover" },
    }),
  }));

const incoming = () => [
  { role: "society_chair", userId: people.newChair.id },
  { role: "society_secretary", userId: people.newSecretary.id },
];
const request = (extra = {}) => ({
  academicYear: yearFrom(1),
  officers: incoming(),
  notes: "Keys are with the department office",
  ...extra,
});

before(async () => {
  await db(async (prisma) => {
    const { password } = await prisma.user.findUnique({
      where: { id: users.memberA.id },
      select: { password: true },
    });
    const role = (name, level) =>
      prisma.role.upsert({
        where: { name },
        update: {},
        create: {
          name,
          displayName: name.replace("society_", "").replace("_", " "),
          level,
          scope: "society",
        },
      });
    for (const [name, level] of [
      ["society_faculty_advisor", "faculty_advisor"],
      ["society_secretary", "office_bearer"],
      ["society_member", "member"],
      ["society_chair", "office_bearer"],
      ["ieee_member", "member"],
    ])
      roles[name] = await role(name, level);

    const add = async (key, roleName, societyId = A) => {
      const user = await prisma.user.create({
        data: {
          email: `${key.toLowerCase()}.${RUN}@handover.test`,
          name: `Handover ${key}`,
          password,
          societyId,
        },
      });
      people[key] = { id: user.id, email: user.email };
      if (roleName)
        await prisma.appointment.create({
          data: {
            userId: user.id,
            roleId: roles[roleName].id,
            societyId,
            status: "approved",
            proposedById: users.admin.id,
            approvedById: users.admin.id,
          },
        });
    };
    await add("advisorA", "society_faculty_advisor");
    await add("advisorB", "society_faculty_advisor", B);
    await add("oldSecretary", "society_secretary");
    await add("coAdvisor", "society_faculty_advisor");
    // an officer whose term ran out without anyone ending the appointment
    await add("lapsed", "society_secretary");
    await prisma.appointment.updateMany({
      where: { userId: people.lapsed.id },
      data: {
        termStart: new Date("2024-01-01"),
        termEnd: new Date("2025-01-01"),
      },
    });
    await add("newChair", "ieee_member");
    await add("newSecretary", null);
    await add("outsider", null, B);

    const statusOf = async (category, societyId) =>
      (await prisma.taskStatusDef.findFirst({
        where: { societyId, category },
      })) ||
      prisma.taskStatusDef.create({
        data: { societyId, name: `${category}-${RUN}`, category, position: 9 },
      });
    const open = await statusOf("open", A);
    const done = await statusOf("done", A);
    const task = async (key, assignees, extra = {}) => {
      const row = await prisma.task.create({
        data: {
          societyId: A,
          title: `${key}-${RUN}`,
          statusId: open.id,
          position: 1,
          createdById: assignees[0],
          assignees: { create: assignees.map((userId) => ({ userId })) },
          ...extra,
        },
      });
      tasks[key] = row.id;
    };
    await task("chairs", [users.chairA.id]);
    await task("secretarys", [people.oldSecretary.id]);
    await task("shared", [users.chairA.id, people.newChair.id]);
    await task("finished", [users.chairA.id], { statusId: done.id });
    await task("personal", [users.chairA.id], { isPrivate: true });

    await prisma.societyTerm.create({
      data: {
        societyId: A,
        academicYear: yearFrom(0),
        allocatedBudget: 900,
      },
    });
  });
});

describe("who may hand a unit over", () => {
  test("officers, members and another unit's advisor are refused", async () => {
    const before = await state();
    for (const who of ["chairA", "memberA", "loner", "advisorB"]) {
      await expect(403, preview(who));
      await expect(403, handOver(who, request()));
    }
    assert.deepEqual(await state(), before);
  });

  test("the advisor sees officers, their open tasks and only the unit's people", async () => {
    const { data } = await expect(200, preview("advisorA"));
    const chair = data.officers.find((o) => o.userId === users.chairA.id);
    assert.equal(chair.openTasks, 2); // chairs + shared, not finished or personal
    assert.ok(data.officers.every((o) => o.userId !== people.advisorA.id));
    const offered = data.candidates.map((c) => c.id);
    assert.ok(offered.includes(people.newSecretary.id));
    assert.ok(!offered.includes(people.outsider.id));
    assert.ok(
      data.positions.every((p) => p.role !== "society_faculty_advisor"),
    );
    assert.equal(data.term.academicYear, yearFrom(0));
    assert.equal(data.term.checklistDone, false);
  });
});

describe("a handover that cannot happen changes nothing", () => {
  const refused = [
    ["no chair", () => ({ officers: [incoming()[1]] }), 400],
    ["a bad year", () => ({ academicYear: "2031" }), 400],
    ["officers not a list", () => ({ officers: {} }), 400],
    [
      "an id that is not one",
      () => ({ officers: [{ role: "society_chair", userId: { not: "x" } }] }),
      400,
    ],
    [
      "one position twice",
      () => ({
        officers: [
          incoming()[0],
          { role: "society_chair", userId: people.newSecretary.id },
        ],
      }),
      400,
    ],
    ["notes that are not text", () => ({ notes: { set: "x" } }), 400],
    ["a negative budget", () => ({ budget: "-1" }), 400],
    ["a budget from the advisor", () => ({ budget: "1" }), 403],
    [
      "a year far ahead",
      () => ({ academicYear: "2098-2099", acceptIncomplete: true }),
      400,
    ],
    [
      "someone from another unit",
      () => ({
        officers: [{ role: "society_chair", userId: people.outsider.id }],
      }),
      404,
    ],
    [
      "the advisor appointing themself",
      () => ({
        officers: [{ role: "society_chair", userId: people.advisorA.id }],
      }),
      403,
    ],
    [
      "a new faculty advisor",
      () => ({
        officers: [
          { role: "society_faculty_advisor", userId: people.newChair.id },
        ],
      }),
      403,
    ],
    [
      "a member role",
      () => ({
        officers: [{ role: "society_member", userId: people.newChair.id }],
      }),
      403,
    ],
    ["an open checklist", () => ({}), 409],
    [
      "someone who already advises the unit",
      () => ({
        officers: [{ role: "society_chair", userId: people.coAdvisor.id }],
        acceptIncomplete: true,
      }),
      409,
    ],
  ];
  for (const [label, change, status] of refused) {
    test(label, async () => {
      const before = await state();
      await expect(status, handOver("advisorA", request(change())));
      assert.deepEqual(await state(), before);
    });
  }
});

describe("the handover", () => {
  let result;
  before(async () => {
    // log the outgoing chair in first: the same session must lose access
    await expect(200, as("chairA", "GET", `/tasks?societyId=${A}`));
    result = await expect(
      200,
      handOver("advisorA", request({ acceptIncomplete: true })),
    );
  });

  test("reports what changed", () => {
    assert.deepEqual(result.data, {
      academicYear: yearFrom(1),
      started: 2,
      ended: 3, // chair and both secretaries; the new chair's membership is not counted
      movedTasks: 3,
    });
  });

  test("swaps the positions and keeps the outgoing officers as members", async () => {
    assert.deepEqual(await liveRoles(people.newChair.id), ["society_chair"]);
    assert.deepEqual(await liveRoles(people.newSecretary.id), [
      "society_secretary",
    ]);
    assert.deepEqual(await liveRoles(users.chairA.id), ["society_member"]);
    assert.deepEqual(await liveRoles(people.oldSecretary.id), [
      "society_member",
    ]);
    assert.deepEqual(await liveRoles(people.advisorA.id), [
      "society_faculty_advisor",
    ]);
  });

  test("does not give a run-out officer access again", async () => {
    assert.deepEqual(await liveRoles(people.lapsed.id), []);
  });

  test("leaves the other unit alone", async () => {
    assert.deepEqual(await liveRoles(users.chairB.id, B), ["society_chair"]);
  });

  test("takes the old access away at once", async () => {
    await expect(403, preview("chairA"));
    // deleting someone else's task needs an officer's permission
    await expect(403, as("chairA", "DELETE", `/tasks/${tasks.secretarys}`));
  });

  test("moves open tasks to the same position, the rest to the chair", async () => {
    assert.deepEqual(await assigneesOf(tasks.chairs), [people.newChair.id]);
    assert.deepEqual(await assigneesOf(tasks.secretarys), [
      people.newSecretary.id,
    ]);
    assert.deepEqual(await assigneesOf(tasks.shared), [people.newChair.id]);
    assert.deepEqual(await assigneesOf(tasks.finished), [users.chairA.id]);
    assert.deepEqual(await assigneesOf(tasks.personal), [users.chairA.id]);
  });

  test("opens the new term and archives the earlier one", async () => {
    const terms = await db((prisma) =>
      prisma.societyTerm.findMany({
        where: {
          societyId: A,
          academicYear: { in: [yearFrom(0), yearFrom(1)] },
        },
        orderBy: { academicYear: "asc" },
      }),
    );
    assert.equal(terms[0].status, "ARCHIVED_TERM");
    assert.equal(terms[1].status, "OPEN");
    assert.equal(terms[1].chairId, people.newChair.id);
    // the advisor cannot set it, so the term takes the unit's own budget
    const society = await db((prisma) =>
      prisma.society.findUnique({ where: { id: A } }),
    );
    assert.equal(String(terms[1].allocatedBudget), String(society.budget));
    assert.equal(terms[1].handoverNotes, "Keys are with the department office");
  });

  test("lists the new officers, records it and tells both sides", async () => {
    await db(async (prisma) => {
      const bearers = await prisma.officeBearer.findMany({
        where: { societyId: A, termYear: YEAR + 1 },
      });
      assert.equal(bearers.length, 2);
      assert.ok(bearers.every((b) => !b.position.startsWith("Society ")));
      assert.equal(
        await prisma.auditLog.count({
          where: { action: "officer_handover", userId: people.advisorA.id },
        }),
        1,
      );
      for (const id of [people.newChair.id, users.chairA.id])
        assert.ok(
          await prisma.notification.count({
            where: { userId: id, type: "appointment" },
          }),
        );
    });
  });

  test("running it again changes nobody", async () => {
    const before = await state();
    const { data } = await expect(200, handOver("advisorA", request()));
    assert.deepEqual([data.started, data.ended, data.movedTasks], [0, 0, 0]);
    const after = await state();
    assert.equal(after.appointments, before.appointments);
    assert.equal(after.terms, before.terms);
    assert.equal(after.bearers, before.bearers);
  });

  test("does not wait for inserts that only point at the society", async () => {
    let during;
    await db((prisma) =>
      prisma.$transaction(
        async (tx) => {
          // the lock a foreign-key check holds while an appointment is being added
          await tx.$queryRaw`SELECT id FROM societies WHERE id = ${A}::uuid FOR KEY SHARE`;
          during = handOver("advisorA", request({ acceptIncomplete: true }));
          const first = await Promise.race([
            during.then(() => "handed over"),
            new Promise((done) => setTimeout(done, 4000, "blocked")),
          ]);
          assert.equal(first, "handed over");
        },
        { timeout: 20000 },
      ),
    );
    await expect(200, during);
  });

  test("the super admin can set the term's budget", async () => {
    await expect(200, handOver("admin", request({ budget: "2500.50" })));
    const term = await db((prisma) =>
      prisma.societyTerm.findFirst({
        where: { societyId: A, academicYear: yearFrom(1) },
      }),
    );
    assert.equal(String(term.allocatedBudget), "2500.5");
  });

  test("handovers cannot walk further ahead one year at a time", async () => {
    const before = await state();
    await expect(
      400,
      handOver("advisorA", request({ academicYear: yearFrom(2) })),
    );
    assert.deepEqual(await state(), before);
    const { data } = await expect(200, preview("advisorA"));
    assert.equal(data.nextAcademicYear, yearFrom(1)); // never offers a refused year
  });

  test("renews an incoming officer whose dates have run out", async () => {
    await db((prisma) =>
      prisma.appointment.updateMany({
        where: { userId: people.newChair.id, status: "approved" },
        data: {
          termStart: new Date("2024-01-01"),
          termEnd: new Date("2025-01-01"),
        },
      }),
    );
    const { data } = await expect(200, handOver("advisorA", request()));
    assert.equal(data.started, 1);
    const live = await db((prisma) =>
      prisma.appointment.findMany({
        where: { userId: people.newChair.id, status: "approved" },
      }),
    );
    assert.deepEqual(
      live.map((a) => a.termEnd),
      [null],
    );
  });

  test("takes someone replaced in the same year off that year's list", async () => {
    const listed = () =>
      db(async (prisma) =>
        (
          await prisma.officeBearer.findMany({
            where: { societyId: A, termYear: YEAR + 1 },
          })
        )
          .map((b) => b.email)
          .sort(),
      );
    assert.deepEqual(
      await listed(),
      [people.newChair.email, people.newSecretary.email].sort(),
    );
    await expect(
      200,
      handOver("advisorA", request({ officers: [incoming()[0]] })),
    );
    assert.deepEqual(await listed(), [people.newChair.email]);
  });

  test("a far-ahead term that was archived can be run again", async () => {
    const far = { societyId: A, academicYear: yearFrom(4) };
    await db((prisma) =>
      prisma.societyTerm.create({
        data: { ...far, status: "ARCHIVED_TERM" },
      }),
    );
    await expect(
      200,
      handOver(
        "advisorA",
        request({ academicYear: far.academicYear, acceptIncomplete: true }),
      ),
    );
    // put the unit's terms back for the tests that follow
    await db(async (prisma) => {
      await prisma.societyTerm.deleteMany({ where: far });
      await prisma.societyTerm.updateMany({
        where: { societyId: A, academicYear: yearFrom(1) },
        data: { status: "OPEN" },
      });
    });
  });

  test("an earlier year than the latest term is refused", async () => {
    await expect(
      409,
      handOver("advisorA", request({ academicYear: yearFrom(-1) })),
    );
  });
});

describe("authority that ends while the request is in flight", () => {
  test("is checked again before anything changes", async () => {
    await expect(200, preview("advisorB", B)); // permissions are now cached
    await db((prisma) =>
      prisma.appointment.updateMany({
        where: { userId: people.advisorB.id },
        data: { status: "ended", termEnd: new Date() },
      }),
    );
    const before = await state();
    const officers = [{ role: "society_chair", userId: users.chairB.id }];
    await expect(403, handOver("advisorB", request({ officers }), B));
    assert.deepEqual(await state(), before);
  });
});

describe("the older checklist write", () => {
  test("takes only booleans, text and known statuses", async () => {
    const term = await db((prisma) =>
      prisma.societyTerm.findFirst({
        where: { societyId: A, academicYear: yearFrom(1) },
      }),
    );
    const url = `/societies/${A}/terms/${term.id}/handover`;
    for (const body of [
      { reportsSubmitted: "yes" },
      { notes: { set: "x" } },
      { status: "CLOSED" },
    ])
      await expect(400, as("admin", "PATCH", url, body));
    await expect(200, as("admin", "PATCH", url, { reportsSubmitted: true }));
  });
});
