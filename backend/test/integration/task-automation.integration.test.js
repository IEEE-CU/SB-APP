"use strict";

/**
 * Tasks the app creates (services/tasks/automation.js): templates, monthly repeats and the
 * report task for a completed event.
 *
 * Fixtures: chairA / chairB run units A / B, memberA may view and create in A, loner has no
 * unit. A secretary and a treasurer are added to unit A here; A has no webmaster.
 *
 * Needs a running harness: TEST_BASE_URL + TEST_READY_FILE (helpers/target.js).
 */

const { test, describe, before } = require("node:test");
const assert = require("node:assert/strict");

const { requireHarnessTarget, withDatabase } = require("./helpers/target");
const { createSession } = require("./helpers/session");
const { runSchedules } = require("../../src/services/tasks/automation");

const target = requireHarnessTarget();
const session = createSession(target);
const { users, societies } = target.ready.fixtures;
const A = societies.A.id;
const B = societies.B.id;
const MISSING = "5f5f5f5f-5f5f-4f5f-8f5f-5f5f5f5f5f5f";

const call = (who, method, route, body) =>
  session.request(who, method, route, body ? { body } : {});
async function expect(status, pending) {
  const res = await pending;
  assert.equal(res.status, status, res.text.slice(0, 300));
  return res.body;
}
const db = (work) => withDatabase(target, work);

// The branch's calendar day, `offset` days from today.
const day = (offset = 0) =>
  new Date(
    Date.parse(
      `${new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format()}T00:00:00Z`,
    ) +
      offset * 24 * 3600 * 1000,
  )
    .toISOString()
    .slice(0, 10);

const tasksWhere = (where) =>
  db((prisma) =>
    prisma.task.findMany({
      where,
      include: { assignees: true, checklist: true, activity: true },
      orderBy: { dueDate: "asc" },
    }),
  );

let secretary;
let treasurer;

before(async () => {
  [secretary, treasurer] = await db(async (prisma) => {
    const people = [];
    for (const name of ["society_secretary", "society_treasurer"]) {
      const role = await prisma.role.upsert({
        where: { name },
        create: {
          name,
          displayName: name,
          level: "office_bearer",
          scope: "society",
        },
        update: {},
      });
      const view = await prisma.permission.findUnique({
        where: { key: "community_hub:view" },
      });
      await prisma.rolePermission.create({
        data: {
          roleId: role.id,
          permissionId: view.id,
          accessLevel: "limited_own_scope",
        },
      });
      const user = await prisma.user.create({
        data: {
          email: `${name}@automation.integration.test`,
          password: "not-a-login",
          name,
          societyId: A,
        },
      });
      await prisma.appointment.create({
        data: {
          userId: user.id,
          roleId: role.id,
          societyId: A,
          status: "approved",
          proposedById: users.admin.id,
          approvedById: users.admin.id,
        },
      });
      people.push(user.id);
    }
    return people;
  });
});

describe("templates", () => {
  const use = (who, key, body) =>
    call(who, "POST", `/tasks/templates/${key}`, body);

  test("lists the templates to signed-in people only", async () => {
    await expect(401, call(null, "GET", "/tasks/templates"));
    const { data } = await expect(
      200,
      call("memberA", "GET", "/tasks/templates"),
    );
    assert.deepEqual(
      data.map((t) => t.key),
      ["technical-talk", "monthly-report"],
    );
  });

  test("creates the whole set, assigned by position and dated from the talk", async () => {
    const { data } = await expect(
      201,
      use("chairA", "technical-talk", {
        societyId: A,
        name: "Edge AI",
        date: day(30),
      }),
    );
    assert.equal(data.title, "Technical talk: Edge AI");
    assert.equal(data.dueDate.slice(0, 10), day(30));
    const steps = await tasksWhere({ parentId: data.id });
    assert.deepEqual(
      steps.map((t) => [t.title, t.dueDate.toISOString().slice(0, 10)]).sort(),
      [
        ["Approve the budget", day(16)],
        ["Book the venue", day(16)],
        ["Collect feedback and attendance", day(32)],
        ["Confirm the speaker", day(9)],
        ["Publish the announcement and registration", day(20)],
        ["Run the session", day(30)],
      ].sort(),
    );
    const who = (title) =>
      steps.find((t) => t.title === title).assignees.map((a) => a.userId);
    assert.deepEqual(who("Book the venue"), [secretary]);
    assert.deepEqual(who("Approve the budget"), [treasurer]);
    assert.deepEqual(who("Run the session"), [users.chairA.id]);
    // Nobody is the webmaster, so that step waits for someone to take it.
    assert.deepEqual(who("Publish the announcement and registration"), []);
    const [parent] = await tasksWhere({ id: data.id });
    assert.equal(parent.checklist.length, 4);

    const notified = await db((prisma) =>
      prisma.notification.count({
        where: {
          userId: secretary,
          link: { in: steps.map((t) => `/tasks?task=${t.id}`) },
        },
      }),
    );
    assert.equal(notified, 2);
    const self = await db((prisma) =>
      prisma.notification.count({
        where: { userId: users.chairA.id, link: `/tasks?task=${data.id}` },
      }),
    );
    assert.equal(self, 0, "you are not told about what you just did");
  });

  test("never dates a step before today", async () => {
    const { data } = await expect(
      201,
      use("chairA", "technical-talk", {
        societyId: A,
        name: "Tomorrow",
        date: day(1),
      }),
    );
    const steps = await tasksWhere({ parentId: data.id });
    for (const step of steps)
      assert.ok(step.dueDate.toISOString().slice(0, 10) >= day(0), step.title);
  });

  test("names a monthly report after its month when none is given", async () => {
    const { data } = await expect(
      201,
      use("memberA", "monthly-report", { societyId: A, date: day(10) }),
    );
    assert.match(data.title, /^Monthly report, \w+ \d{4}$/);
    assert.deepEqual(
      data.assignees.map((a) => a.id),
      [secretary],
    );
  });

  test("refuses other units, anonymous callers and bad input, creating nothing", async () => {
    const before = await db((prisma) => prisma.task.count());
    const good = { societyId: A, name: "x", date: day(5) };
    await expect(401, use(null, "technical-talk", good));
    await expect(403, use("chairB", "technical-talk", good));
    await expect(403, use("loner", "technical-talk", good));
    await expect(404, use("chairA", "no-such-template", good));
    await expect(404, use("chairA", "__proto__", good));
    for (const body of [
      { ...good, name: undefined },
      { ...good, name: "   " },
      { ...good, name: "n".repeat(121) },
      { ...good, date: undefined },
      { ...good, date: day(-1) },
      { ...good, date: "soon" },
      { ...good, societyId: undefined },
      { ...good, societyId: { not: null } },
      { ...good, listId: MISSING },
    ])
      await expect(400, use("chairA", "technical-talk", body));
    await expect(
      404,
      use("admin", "technical-talk", { ...good, societyId: MISSING }),
    );
    assert.equal(await db((prisma) => prisma.task.count()), before);
  });
});

describe("monthly repeats", () => {
  const make = (who, body) => call(who, "POST", "/tasks/schedules", body);
  const fields = (title, extra = {}) => ({
    societyId: A,
    title,
    dueDay: 28,
    position: "secretary",
    ...extra,
  });
  const month = new Intl.DateTimeFormat("en-GB", {
    month: "long",
    year: "numeric",
    timeZone: "Asia/Kolkata",
  }).format();
  const made = (title) =>
    tasksWhere({ societyId: A, title: { startsWith: title } });
  const dayOfMonth = Number(day(0).slice(8));

  test("only the unit's managers see or change them", async () => {
    const { data } = await expect(201, make("chairA", fields("Guarded")));
    // A member of the unit is refused; an outsider is not told the repeat exists.
    for (const [who, status] of [
      ["memberA", 403],
      ["chairB", 404],
      ["loner", 404],
    ]) {
      await expect(403, call(who, "GET", `/tasks/schedules?societyId=${A}`));
      await expect(403, make(who, fields(`no ${who}`)));
      const route = `/tasks/schedules/${data.id}`;
      await expect(status, call(who, "PATCH", route, { active: false }));
      await expect(status, call(who, "DELETE", route));
    }
    await expect(401, call(null, "GET", `/tasks/schedules?societyId=${A}`));
    await expect(404, call("chairA", "DELETE", `/tasks/schedules/${MISSING}`));
    await expect(400, call("chairA", "DELETE", "/tasks/schedules/nope"));
    await expect(200, call("admin", "GET", `/tasks/schedules?societyId=${A}`));
  });

  test("refuses bad input", async () => {
    for (const extra of [
      { title: "" },
      { title: "t".repeat(151) },
      { dueDay: 0 },
      { dueDay: 29 },
      { dueDay: 2.5 },
      { dueDay: "5" },
      { dueDay: undefined },
      { position: "president" },
      { active: "yes" },
      { societyId: "x" },
    ])
      await expect(400, make("chairA", fields("bad", extra)));
    await expect(201, make("chairA", fields("Unique name")));
    await expect(409, make("chairA", fields("unique NAME")));
  });

  test("creates this month's task at once when the day is still ahead", async () => {
    await expect(201, make("chairA", fields("Minutes", { dueDay: 28 })));
    const tasks = await made("Minutes");
    if (dayOfMonth > 28) return assert.equal(tasks.length, 0);
    assert.equal(tasks.length, 1);
    assert.equal(tasks[0].title, `Minutes, ${month}`);
    assert.equal(
      tasks[0].dueDate.toISOString().slice(0, 10),
      `${day(0).slice(0, 8)}28`,
    );
    assert.deepEqual(
      tasks[0].assignees.map((a) => a.userId),
      [secretary],
    );
    assert.equal(tasks[0].activity[0].actorId, null);
    // Nobody owns it, so access follows current positions only.
    assert.equal(tasks[0].createdById, null);
  });

  test("starts next month when this month's day has passed", async (t) => {
    if (dayOfMonth === 1) return t.skip("no day has passed on the 1st");
    await expect(201, make("chairA", fields("Late start", { dueDay: 1 })));
    assert.equal((await made("Late start")).length, 0);
  });

  test("the hourly job creates each month's task once, however often it runs", async () => {
    const { data } = await expect(
      201,
      make("chairA", fields("vTools", { dueDay: 5 })),
    );
    // A later month, run by several instances at once.
    const later = new Date("2031-03-02T06:00:00Z");
    const run = (now) => db((prisma) => runSchedules({ db: prisma, now }));
    const results = await Promise.all([run(later), run(later), run(later)]);
    assert.deepEqual(results, [0, 0, 0]);
    const tasks = await made("vTools, March 2031");
    assert.equal(tasks.length, 1);
    assert.equal(tasks[0].dueDate.toISOString().slice(0, 10), "2031-03-05");

    // Deleting the task does not bring it back that month.
    await db((prisma) => prisma.task.delete({ where: { id: tasks[0].id } }));
    await run(later);
    assert.equal((await made("vTools, March 2031")).length, 0);

    // Paused: nothing new. Deleted: the old tasks stay.
    await expect(
      200,
      call("chairA", "PATCH", `/tasks/schedules/${data.id}`, { active: false }),
    );
    await run(new Date("2031-04-02T06:00:00Z"));
    assert.equal((await made("vTools, April 2031")).length, 0);
    const before = (await made("vTools")).length;
    await expect(200, call("chairA", "DELETE", `/tasks/schedules/${data.id}`));
    assert.equal((await made("vTools")).length, before);
  });

  test("a unit has at most 20", async () => {
    for (let i = 0; i < 20; i += 1)
      await expect(
        201,
        make("chairB", { societyId: B, title: `n${i}`, dueDay: 28 }),
      );
    await expect(
      400,
      make("chairB", { societyId: B, title: "n20", dueDay: 28 }),
    );
  });
});

describe("a completed event", () => {
  const createEvent = async (title, offset = 0) =>
    (
      await expect(
        201,
        call("chairA", "POST", "/events", {
          title,
          societyId: A,
          date: day(offset),
          description: "d",
          eventType: "Workshop",
          venue: "Hall",
          participants: 10,
          time: "10:00",
        }),
      )
    ).data;
  const complete = (who, id) => call(who, "POST", `/events/${id}/complete`);
  const reportsFor = (title) =>
    tasksWhere({ societyId: A, title: `Write the report for ${title}` });

  test("gives the secretary a report task due in a week, once", async () => {
    const event = await createEvent("Robotics day");
    assert.equal((await reportsFor("Robotics day")).length, 0);
    const { data } = await expect(200, complete("chairA", event.id));
    assert.equal(data.status, "COMPLETED");
    const [task, ...more] = await reportsFor("Robotics day");
    assert.equal(more.length, 0);
    assert.equal(task.dueDate.toISOString().slice(0, 10), day(7));
    assert.deepEqual(
      task.assignees.map((a) => a.userId),
      [secretary],
    );
    assert.equal(task.createdById, users.chairA.id);

    await expect(200, complete("chairA", event.id));
    assert.equal((await reportsFor("Robotics day")).length, 1);
  });

  test("two people marking it at once still make one task", async () => {
    const event = await createEvent("Twice", -3);
    const results = await Promise.all([
      complete("chairA", event.id),
      complete("admin", event.id),
    ]);
    assert.deepEqual(
      results.map((r) => r.status),
      [200, 200],
    );
    assert.equal((await reportsFor("Twice")).length, 1);
  });

  test("refuses people who may not edit it, and events still to come", async () => {
    const event = await createEvent("Not yours");
    await expect(401, complete(null, event.id));
    await expect(403, complete("chairB", event.id));
    await expect(403, complete("memberA", event.id));
    await expect(403, complete("loner", event.id));
    await expect(404, complete("chairA", MISSING));
    await expect(400, complete("chairA", "nope"));
    const future = await createEvent("Next week", 7);
    await expect(400, complete("chairA", future.id));
    for (const title of ["Not yours", "Next week"])
      assert.equal((await reportsFor(title)).length, 0);
    // A request body cannot set the status by the back door.
    await expect(
      200,
      call("chairA", "PATCH", `/events/${event.id}`, { status: "COMPLETED" }),
    );
    assert.equal((await reportsFor("Not yours")).length, 0);
  });
});
