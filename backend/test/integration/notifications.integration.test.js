"use strict";

/**
 * Notifications over HTTP and Socket.IO.
 *
 * Policy under test:
 *   - each producer saves one notification per recipient, never for the person who acted;
 *   - only people allowed to see the subject are told (announcement audience, society scope);
 *   - overlapping requests that make one change notify once; a refused request notifies nobody;
 *   - the change and its notifications are one transaction;
 *   - reading is owner-only, and the owner's open sockets (nobody else's) get the live events.
 *
 * Fixtures: admin (sb_branch_counselor), chairA (chair, society A), chairB (society B),
 * memberA (member, society A), loner (no position). An advisor for society A is added here.
 * Needs a running harness: TEST_BASE_URL + TEST_READY_FILE (helpers/target.js).
 */

const { test, describe, before, beforeEach, after } = require("node:test");
const assert = require("node:assert/strict");
const bcrypt = require("bcryptjs");

const { withVersion } = require("./helpers/approval");
const { requireHarnessTarget, withDatabase } = require("./helpers/target");
const { TEST_PASSWORD, USERS } = require("./helpers/fixtures");
const { createSocketTracker } = require("./helpers/socket-client");
const {
  sendReminders,
  deleteOldNotifications,
} = require("../../src/services/reminders");

const target = requireHarnessTarget();
const { users, societies, channels, conversation } = target.ready.fixtures;
const A = societies.A.id;
const RUN = Date.now();
const DAY = 86400000;

const db = (fn) => withDatabase(target, fn);
const sockets = createSocketTracker();
const emails = Object.fromEntries(
  Object.entries(USERS).map(([key, u]) => [key, u.email]),
);
const ids = Object.fromEntries(
  Object.entries(users).map(([key, u]) => [key, u.id]),
);
const tokens = {};

async function tokenFor(key) {
  if (tokens[key]) return tokens[key];
  const res = await fetch(`${target.baseUrl}/api/v1/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: emails[key], password: TEST_PASSWORD }),
  });
  assert.equal(res.status, 200, `login failed for ${key}`);
  tokens[key] = (await res.json()).data.token;
  return tokens[key];
}

async function call(key, method, route, body) {
  body = await withVersion(
    method,
    route,
    body,
    async (path) => (await call("admin", "GET", path)).body,
  );
  const res = await fetch(`${target.baseUrl}/api/v1${route}`, {
    method,
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${await tokenFor(key)}`,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, body: await res.json().catch(() => null) };
}

const reminderStatus = (prisma, name) =>
  prisma.taskStatusDef.upsert({
    where: { societyId_name: { societyId: A, name } },
    create: {
      societyId: A,
      name,
      category: name === "rem-done" ? "done" : "open",
    },
    update: {},
  });

async function ok(key, method, route, body) {
  const res = await call(key, method, route, body);
  assert.ok(
    res.status < 300,
    `${method} ${route} -> ${res.status} ${JSON.stringify(res.body)}`,
  );
  return res.body.data;
}

/** Everything saved since the last reset, as { user key -> [rows] }. */
async function saved() {
  const rows = await db((prisma) => prisma.notification.findMany());
  const out = {};
  for (const row of rows) {
    const key = Object.keys(ids).find((k) => ids[k] === row.userId);
    (out[key] ??= []).push(row);
  }
  return out;
}
const toldKeys = (map) => Object.keys(map).sort();

const eventBody = (label, days = 10) => ({
  societyId: A,
  title: `${label}-${RUN}`,
  date: new Date(Date.now() + days * DAY).toISOString(),
  time: "10:00",
  venue: "Hall 1",
  eventType: "Workshop",
  participants: 10,
  description: "x",
});

before(async () => {
  const password = await bcrypt.hash(TEST_PASSWORD, 4);
  await db(async (prisma) => {
    const permission = (module, action) =>
      prisma.permission.upsert({
        where: { key: `${module}:${action}` },
        update: {},
        create: { module, action, key: `${module}:${action}` },
      });
    const approve = await permission("reports", "approve");
    const view = await prisma.permission.findUnique({
      where: { key: "reports:view" },
    });
    for (const action of ["view", "create", "approve"])
      await permission("finance", action);
    const role = await prisma.role.create({
      data: {
        name: "society_faculty_advisor",
        displayName: "Society Faculty Advisor",
        level: "faculty_advisor",
        scope: "society",
      },
    });
    // As in the real matrix, the advisor also has Community Hub.
    const hub = await prisma.permission.findUnique({
      where: { key: "community_hub:view" },
    });
    // and may edit reports, as the real matrix allows
    const edit = await permission("reports", "edit");
    for (const p of [approve, view, edit, hub])
      await prisma.rolePermission.create({
        data: { roleId: role.id, permissionId: p.id, accessLevel: "full" },
      });
    const chair = await prisma.role.findUnique({
      where: { name: "society_chair" },
    });
    for (const [module, action] of [
      ["members", "view"],
      ["members", "create"],
      ["finance", "view"],
    ]) {
      const p = await permission(module, action);
      await prisma.rolePermission.create({
        data: { roleId: chair.id, permissionId: p.id, accessLevel: "full" },
      });
    }
    await prisma.role.create({
      data: {
        name: "society_secretary",
        displayName: "Society Secretary",
        level: "office_bearer",
        scope: "society",
      },
    });
    emails.advisorA = `advisor.a.${RUN}@integration.test`;
    const advisor = await prisma.user.create({
      data: {
        email: emails.advisorA,
        password,
        name: "Advisor A",
        societyId: A,
      },
    });
    ids.advisorA = advisor.id;
    await prisma.appointment.create({
      data: {
        userId: advisor.id,
        roleId: role.id,
        societyId: A,
        status: "approved",
        proposedById: ids.admin,
        approvedById: ids.admin,
      },
    });
  });
});

beforeEach(() => db((prisma) => prisma.notification.deleteMany()));
after(() => sockets.closeAll());

describe("announcements", () => {
  const post = (key, targetAudience, societyId) =>
    call(key, "POST", "/announcements", {
      title: `ann-${RUN}`,
      message: "Body",
      targetAudience,
      societyId,
    });

  test("ALL reaches everyone with a position except the author", async () => {
    const res = await post("admin", "ALL");
    assert.equal(res.status, 201);
    const map = await saved();
    assert.deepEqual(toldKeys(map), [
      "advisorA",
      "chairA",
      "chairB",
      "memberA",
    ]);
    assert.equal(map.memberA.length, 1);
    assert.equal(map.memberA[0].link, `/announcements/${res.body.data.id}`);
    assert.equal(map.memberA[0].isRead, false);
  });

  test("LEADERSHIP leaves members out; SOCIETY stays inside the society", async () => {
    assert.equal((await post("admin", "LEADERSHIP")).status, 201);
    assert.deepEqual(toldKeys(await saved()), ["advisorA", "chairA", "chairB"]);
    await db((prisma) => prisma.notification.deleteMany());
    assert.equal((await post("chairA", "SOCIETY", A)).status, 201);
    const map = await saved();
    assert.deepEqual(toldKeys(map), ["advisorA", "memberA"]);
    assert.equal(map.memberA[0].societyId, A);
  });

  test("everyone told can open the link", async () => {
    await post("chairA", "SOCIETY", A);
    for (const [key, [row]] of Object.entries(await saved()))
      assert.equal((await call(key, "GET", row.link)).status, 200, key);
  });

  test("a position that ended or has not started yet gets nothing", async () => {
    const where = { userId: ids.memberA };
    const set = (data) =>
      db((prisma) => prisma.appointment.updateMany({ where, data }));
    try {
      await set({ termEnd: new Date(Date.now() - DAY) });
      await post("chairA", "SOCIETY", A);
      await set({ termEnd: null, termStart: new Date(Date.now() + DAY) });
      await post("chairA", "SOCIETY", A);
      assert.deepEqual(toldKeys(await saved()), ["advisorA"]);
    } finally {
      await set({ termEnd: null, termStart: new Date(Date.now() - DAY) });
    }
  });

  test("refused and failed requests notify nobody", async () => {
    assert.equal((await post("chairA", "ALL")).status, 403);
    const missing = "5f5f5f5f-5f5f-4f5f-8f5f-5f5f5f5f5f5f";
    assert.equal((await post("admin", "SOCIETY", missing)).status, 404);
    assert.deepEqual(await saved(), {});
  });

  test("if saving the notifications fails, the announcement is not saved", async () => {
    const title = `atomic-${RUN}`;
    await db((prisma) =>
      prisma.$executeRawUnsafe(
        "ALTER TABLE notifications ADD CONSTRAINT test_refuse CHECK (type <> 'announcement') NOT VALID",
      ),
    );
    try {
      const res = await call("admin", "POST", "/announcements", {
        title,
        message: "Body",
        targetAudience: "ALL",
      });
      assert.equal(res.status, 500);
    } finally {
      await db((prisma) =>
        prisma.$executeRawUnsafe(
          "ALTER TABLE notifications DROP CONSTRAINT test_refuse",
        ),
      );
    }
    assert.equal(
      await db((prisma) => prisma.announcement.count({ where: { title } })),
      0,
    );
  });
});

describe("events", () => {
  test("registered people hear about a new date, time or venue, and nothing else", async () => {
    const event = await ok("chairA", "POST", "/events", eventBody("move"));
    await ok("memberA", "POST", `/events/${event.id}/register`);
    await ok("chairA", "POST", `/events/${event.id}/register`);
    await ok("chairA", "PATCH", `/events/${event.id}`, {
      ...eventBody("move"),
      date: event.date,
      description: "new text",
    });
    assert.deepEqual(await saved(), {});
    await ok("chairA", "PATCH", `/events/${event.id}`, { venue: "Hall 2" });
    const map = await saved();
    assert.deepEqual(toldKeys(map), ["memberA"]);
    assert.match(map.memberA[0].message, /has a new venue$/);
  });

  test("cancelling tells them once; a past event tells nobody", async () => {
    const event = await ok("chairA", "POST", "/events", eventBody("cancel"));
    await ok("memberA", "POST", `/events/${event.id}/register`);
    const results = await Promise.all([
      call("chairA", "DELETE", `/events/${event.id}`),
      call("admin", "DELETE", `/events/${event.id}`),
    ]);
    assert.ok(results.some((r) => r.status === 200));
    const map = await saved();
    assert.deepEqual(toldKeys(map), ["memberA"]);
    assert.equal(map.memberA.length, 1);

    await db((prisma) => prisma.notification.deleteMany());
    const past = await ok("chairA", "POST", "/events", eventBody("old", -10));
    await ok("memberA", "POST", `/events/${past.id}/register`);
    await ok("chairA", "PATCH", `/events/${past.id}`, { venue: "Fixed" });
    await ok("chairA", "DELETE", `/events/${past.id}`);
    assert.deepEqual(await saved(), {});
  });
});

describe("someone whose position has ended", () => {
  const where = { userId: ids.memberA, status: "approved" };
  const setEnd = (termEnd) =>
    db((prisma) => prisma.appointment.updateMany({ where, data: { termEnd } }));

  test("hears nothing about events or cards they were on", async () => {
    const event = await ok("chairA", "POST", "/events", eventBody("gone", 1));
    await ok("memberA", "POST", `/events/${event.id}/register`);
    await setEnd(new Date(Date.now() - 1000));
    try {
      await ok("chairA", "PATCH", `/events/${event.id}`, { venue: "Hall 9" });
      await db((prisma) => sendReminders({ db: prisma }));
      await ok("chairA", "DELETE", `/events/${event.id}`);
      const task = await call("chairA", "POST", "/tasks", {
        title: "Card",
        societyId: A,
        isPrivate: false,
        assignees: [ids.memberA],
      });
      assert.equal(task.status, 400);
      assert.equal((await saved()).memberA, undefined);
    } finally {
      await setEnd(null);
    }
  });
});

describe("what is read, and what a bulk action covers", () => {
  const link = `/community?conversation=${conversation.id}`;
  const row = (createdAt, extra = {}) => ({
    userId: ids.memberA,
    title: "t",
    message: "m",
    createdAt,
    ...extra,
  });
  const add = (data) =>
    db((prisma) => prisma.notification.createMany({ data }));
  const unread = () =>
    db((prisma) =>
      prisma.notification.count({
        where: { userId: ids.memberA, isRead: false },
      }),
    );

  test("an open page reads only its own, up to what was shown", async () => {
    const at = (s) => new Date(Date.UTC(2030, 0, 1, 0, 0, s));
    await add([
      row(at(1), { link }),
      row(at(9), { link }),
      row(at(1), { link: "/tasks" }),
      row(at(1), { link, userId: ids.chairA }),
    ]);
    await ok("memberA", "PATCH", "/notifications/read-link", {
      link,
      upTo: at(5).toISOString(),
    });
    assert.equal(await unread(), 2);
    assert.equal((await saved()).chairA[0].isRead, false);
    const bad = await call("memberA", "PATCH", "/notifications/read-link", {
      link: { not: "x" },
      upTo: at(5).toISOString(),
    });
    assert.equal(bad.status, 400);
  });

  test("a message alert rewritten since it was chosen is not deleted", async () => {
    await add([row(new Date(Date.now() - 60_000))]);
    const id = (await saved()).memberA[0].id;
    const upTo = new Date(Date.now() - 30_000).toISOString();
    await db((prisma) =>
      prisma.notification.updateMany({ data: { createdAt: new Date() } }),
    );
    await ok("memberA", "POST", "/notifications/bulk", {
      action: "delete",
      ids: [id],
      upTo,
    });
    assert.equal((await saved()).memberA.length, 1);
  });

  test("select all holds the rows themselves, whatever changes later", async () => {
    const past = new Date(Date.now() - 60_000);
    await add([
      row(past, { isRead: true, title: "shown" }),
      row(past, { title: "not shown" }),
    ]);
    const chosen = (
      await ok(
        "memberA",
        "GET",
        `/notifications/ids?status=read&upTo=${new Date().toISOString()}`,
      )
    ).length;
    assert.equal(chosen, 1);
    const picked = await ok("memberA", "GET", "/notifications/ids?status=read");
    // Elsewhere the two swap places: same number of read ones, another row.
    await db(async (prisma) => {
      for (const [title, isRead] of [
        ["shown", false],
        ["not shown", true],
      ])
        await prisma.notification.updateMany({
          where: { title },
          data: { isRead },
        });
    });
    await ok("memberA", "POST", "/notifications/bulk", {
      action: "delete",
      ids: picked,
    });
    const left = (await saved()).memberA.map((n) => n.title);
    assert.deepEqual(left, ["not shown"]);
  });

  test("a role without Community Hub hears nothing about tasks", async () => {
    const where = { userId: ids.memberA, status: "approved" };
    const roles = await db(async (prisma) =>
      (await prisma.appointment.findMany({ where })).map((a) => a.roleId),
    );
    const view = {
      roleId: { in: roles },
      permission: { key: "community_hub:view" },
    };
    const grants = await db((prisma) =>
      prisma.rolePermission.findMany({ where: view }),
    );
    await db((prisma) => prisma.rolePermission.deleteMany({ where: view }));
    try {
      const task = await call("chairA", "POST", "/tasks", {
        title: "Card",
        societyId: A,
        isPrivate: false,
        assignees: [ids.memberA],
      });
      assert.equal(task.status, 400);
      assert.equal((await saved()).memberA, undefined);
    } finally {
      await db((prisma) => prisma.rolePermission.createMany({ data: grants }));
    }
  });
});

describe("reports", () => {
  const submit = () =>
    ok("chairA", "POST", "/project-reports", {
      societyId: A,
      title: `report-${RUN}`,
      description: "x",
    });

  test("submitting tells the approver, approving tells the author, once each", async () => {
    const report = await submit();
    let map = await saved();
    assert.deepEqual(toldKeys(map), ["advisorA"]);
    assert.equal(map.advisorA[0].link, `/reports/${report.id}`);

    // Saving it again while submitted is not a new submission.
    await ok("chairA", "PATCH", `/project-reports/${report.id}`, {
      status: "SUBMITTED",
    });
    assert.equal((await saved()).advisorA.length, 1);

    await db((prisma) => prisma.notification.deleteMany());
    const results = await Promise.all([
      call("advisorA", "POST", `/project-reports/${report.id}/approve`),
      call("admin", "POST", `/project-reports/${report.id}/approve`),
    ]);
    assert.deepEqual(results.map((r) => r.status).sort(), [200, 422]);
    map = await saved();
    assert.deepEqual(toldKeys(map), ["chairA"]);
    assert.equal(map.chairA.length, 1);
  });

  test("whoever edited a report cannot approve it", async () => {
    const report = await submit();
    const edited = await ok(
      "advisorA",
      "PATCH",
      `/project-reports/${report.id}`,
      { title: `report-${RUN}-edited` },
    );
    assert.equal(edited.editedByIds.length, 1);

    const own = await call(
      "advisorA",
      "POST",
      `/project-reports/${report.id}/approve`,
    );
    assert.equal(own.status, 403, own.text?.slice(0, 160));

    // and someone who did not edit it, still can
    const other = await call(
      "admin",
      "POST",
      `/project-reports/${report.id}/approve`,
    );
    assert.equal(other.status, 200);

    // every action is listed, so the client can hide what will be refused
    const { permissions } = await ok("chairA", "GET", "/user/permissions");
    const level = (action) =>
      permissions.find((x) => x.module === "reports" && x.action === action)
        ?.accessLevel;
    assert.equal(level("approve"), "none");
    assert.notEqual(level("create"), "none");
  });

  test("two overlapping resubmissions of a draft notify once", async () => {
    const report = await submit();
    await ok("chairA", "PATCH", `/project-reports/${report.id}`, {
      status: "DRAFT",
    });
    await db((prisma) => prisma.notification.deleteMany());
    await Promise.all(
      [1, 2, 3].map(() =>
        ok("chairA", "PATCH", `/project-reports/${report.id}`, {
          status: "SUBMITTED",
        }),
      ),
    );
    assert.equal((await saved()).advisorA.length, 1);
  });

  test("with no approver in the society the super admins are told", async () => {
    await call("admin", "POST", "/project-reports", {
      societyId: societies.B.id,
      title: "own",
      description: "x",
    });
    assert.deepEqual(await saved(), {}, "never the author themselves");
    await ok("chairB", "POST", "/project-reports", {
      societyId: societies.B.id,
      title: "b",
      description: "x",
    });
    assert.deepEqual(toldKeys(await saved()), ["admin"]);
  });
});

describe("appointments", () => {
  const propose = () =>
    ok("chairA", "POST", "/appointments", {
      userId: ids.memberA,
      role: "society_secretary",
      societyId: A,
    });

  test("proposed -> approver; approved -> officer and proposer; ended -> officer, once", async () => {
    const { id } = await propose();
    assert.deepEqual(toldKeys(await saved()), ["advisorA"]);

    await db((prisma) => prisma.notification.deleteMany());
    await ok("advisorA", "POST", `/appointments/${id}/approve`);
    let map = await saved();
    assert.deepEqual(toldKeys(map), ["chairA", "memberA"]);
    assert.match(map.memberA[0].message, /Society Secretary/);

    await db((prisma) => prisma.notification.deleteMany());
    await Promise.all([
      call("advisorA", "POST", `/appointments/${id}/end`),
      call("admin", "POST", `/appointments/${id}/end`),
    ]);
    map = await saved();
    assert.deepEqual(toldKeys(map), ["memberA"]);
    assert.equal(map.memberA.length, 1);
  });

  test("a proposal that is turned down only reaches the proposer", async () => {
    const { id } = await propose();
    await db((prisma) => prisma.notification.deleteMany());
    await ok("advisorA", "POST", `/appointments/${id}/end`);
    const map = await saved();
    assert.deepEqual(toldKeys(map), ["chairA"]);
    assert.equal(map.chairA[0].title, "Officer not approved");
  });
});

describe("boards, replies and finance", () => {
  test("only newly assigned people hear about an assignment", async () => {
    const task = await ok("chairA", "POST", "/tasks", {
      title: "Card",
      societyId: A,
      isPrivate: false,
      assignees: [ids.memberA, ids.chairA],
    });
    let map = await saved();
    assert.deepEqual(toldKeys(map), ["memberA"]);
    assert.equal(map.memberA[0].link, `/tasks?task=${task.id}`);
    await ok("chairA", "PATCH", `/tasks/${task.id}`, {
      title: "Renamed",
      assignees: [ids.memberA, ids.advisorA],
    });
    map = await saved();
    assert.deepEqual(toldKeys(map), ["advisorA", "memberA"]);
    assert.equal(map.memberA.length, 1);

    const meta = await ok("chairA", "GET", `/tasks/meta?societyId=${A}`);
    await ok("chairA", "PATCH", `/tasks/${task.id}`, {
      statusId: meta.statuses.find((x) => x.category === "done").id,
    });
    map = await saved();
    assert.deepEqual(toldKeys(map), ["advisorA", "memberA"]);
    assert.deepEqual(map.memberA.map((n) => n.title).sort(), [
      "Task assigned to you",
      "Task completed",
    ]);
  });

  test("a reply tells the parent's author, by either route, but not about their own", async () => {
    const channel = channels.A.id;
    const parent = await ok(
      "memberA",
      "POST",
      `/channels/${channel}/messages`,
      {
        body: "parent",
      },
    );
    assert.deepEqual(await saved(), {}, "a top-level message is not a reply");
    const replies = `/channels/messages/${parent.id}/replies`;
    await ok("memberA", "POST", replies, { body: "me again" });
    assert.deepEqual(await saved(), {});
    await ok("chairA", "POST", replies, { body: "secret words" });
    await ok("chairA", "POST", `/channels/${channel}/messages`, {
      body: "second",
      parentMessageId: parent.id,
    });
    const map = await saved();
    assert.deepEqual(toldKeys(map), ["memberA"]);
    assert.equal(map.memberA.length, 2);
    for (const row of map.memberA) {
      assert.equal(row.link, `/channels/${channel}`);
      assert.doesNotMatch(row.message, /secret words/);
    }
  });

  test("an author who left the society is not told", async () => {
    const parent = await ok(
      "memberA",
      "POST",
      `/channels/${channels.A.id}/messages`,
      { body: "parent" },
    );
    const where = { userId: ids.memberA, status: "approved" };
    await db((prisma) =>
      prisma.appointment.updateMany({
        where,
        data: { termEnd: new Date(Date.now() - 1000) },
      }),
    );
    try {
      await ok("chairA", "POST", `/channels/messages/${parent.id}/replies`, {
        body: "x",
      });
      assert.deepEqual(await saved(), {});
    } finally {
      await db((prisma) =>
        prisma.appointment.updateMany({ where, data: { termEnd: null } }),
      );
    }
  });

  test("a finance decision tells the creator once", async () => {
    const row = await db((prisma) =>
      prisma.transaction.create({
        data: {
          societyId: A,
          type: "EXPENSE",
          amount: 10,
          category: "Food",
          description: "Snacks",
          date: new Date(),
          createdById: ids.chairA,
          approvalStatus: "PENDING",
        },
      }),
    );
    const results = await Promise.all([
      call("admin", "PATCH", `/transactions/${row.id}/approve`),
      call("admin", "PATCH", `/transactions/${row.id}/reject`),
    ]);
    assert.equal(
      results.filter((r) => r.status === 200).length,
      1,
      JSON.stringify(results),
    );
    const map = await saved();
    assert.deepEqual(toldKeys(map), ["chairA"]);
    assert.equal(map.chairA.length, 1);
  });
});

describe("direct messages", () => {
  const link = `/community?conversation=${conversation.id}`;
  const send = (key, body) =>
    ok(key, "POST", `/conversations/${conversation.id}/messages`, { body });

  test("the other person is told; unread messages share one notification", async () => {
    await send("chairA", "first");
    // At the same moment too.
    await Promise.all([1, 2, 3, 4].map((n) => send("chairA", `more ${n}`)));
    await send("chairA", "<p>the <b>last</b> one</p>");
    let map = await saved();
    assert.deepEqual(toldKeys(map), ["memberA"]);
    assert.equal(map.memberA.length, 1);
    assert.equal(map.memberA[0].message, "the last one");
    assert.equal(map.memberA[0].link, link);

    await ok("memberA", "PATCH", `/notifications/${map.memberA[0].id}/read`);
    await send("chairA", "after reading");
    map = await saved();
    assert.equal(map.memberA.length, 2, "a new one once the old was read");
  });

  test("a reply in the conversation reaches the other person, whoever wrote the parent", async () => {
    const own = await send("chairA", "parent");
    await db((prisma) => prisma.notification.deleteMany());
    await ok("chairA", "POST", `/channels/messages/${own.id}/replies`, {
      body: "to my own message",
    });
    const map = await saved();
    assert.deepEqual(toldKeys(map), ["memberA"]);
    assert.equal(map.memberA[0].type, "message");
  });

  test("replies to different messages at the same moment still share one", async () => {
    const parents = [];
    for (let i = 0; i < 6; i += 1) parents.push(await send("chairA", `p${i}`));
    for (let round = 0; round < 3; round += 1) {
      await db((prisma) => prisma.notification.deleteMany());
      await Promise.all(
        parents.map((p) =>
          ok("chairA", "POST", `/channels/messages/${p.id}/replies`, {
            body: "r",
          }),
        ),
      );
      assert.equal((await saved()).memberA.length, 1);
    }
  });
});

describe("reminders", () => {
  const now = new Date("2031-03-10T06:00:00.000Z");
  const tomorrow = new Date("2031-03-11T00:00:00.000Z");
  const run = (at = now) =>
    db((prisma) => sendReminders({ db: prisma, now: at }));
  let event;
  let card;

  before(() =>
    db(async (prisma) => {
      event = await prisma.event.create({
        data: {
          societyId: A,
          title: "Robotics",
          date: tomorrow,
          time: "10:00",
          venue: "Hall 1",
          eventType: "Workshop",
          participants: 1,
          description: "x",
          registrations: { create: [{ userId: ids.memberA }] },
        },
      });
      const create = async (title, dueDate, assignees, status = "rem-open") =>
        prisma.task.create({
          data: {
            title,
            dueDate,
            societyId: A,
            statusId: (await reminderStatus(prisma, status)).id,
            assignees: { create: assignees.map((userId) => ({ userId })) },
          },
        });
      await create("due", tomorrow, [ids.chairA]);
      await create("done", tomorrow, [ids.chairA], "rem-done");
      await create("later", new Date("2031-03-13T00:00:00.000Z"), [ids.chairA]);
      await create("past", new Date("2031-03-09T00:00:00.000Z"), [ids.chairA]);
      // chairB holds no position in society A, so its tasks are closed to them.
      card = await create("Poster", tomorrow, [ids.advisorA, ids.chairB]);
    }),
  );

  test("each person is reminded once of what is due, even after deleting it", async () => {
    const sent = await Promise.all([run(), run(), run()]);
    assert.equal(
      sent.reduce((a, b) => a + b, 0),
      3,
    );
    const map = await saved();
    assert.deepEqual(toldKeys(map), ["advisorA", "chairA", "memberA"]);
    assert.equal(
      map.memberA[0].message,
      '"Robotics" is on 11 Mar at 10:00 in Hall 1',
    );
    assert.match(map.chairA[0].message, /^"due" is due on 11 Mar$/);
    assert.equal(map.chairA.length, 1);

    await db((prisma) => prisma.notification.deleteMany());
    assert.equal(await run(), 0);
    assert.deepEqual(await saved(), {});
  });

  test("a new date brings a new reminder; done and cancelled things bring none", async () => {
    const later = new Date("2031-03-20T00:00:00.000Z");
    await db(async (prisma) => {
      await prisma.event.update({
        where: { id: event.id },
        data: { date: later },
      });
      await prisma.task.update({
        where: { id: card.id },
        data: {
          dueDate: later,
          statusId: (await reminderStatus(prisma, "rem-done")).id,
        },
      });
    });
    const dayBefore = new Date("2031-03-19T12:00:00.000Z");
    assert.equal(await run(dayBefore), 1);
    assert.deepEqual(toldKeys(await saved()), ["memberA"]);
    await db((prisma) =>
      prisma.event.update({
        where: { id: event.id },
        data: {
          date: new Date("2031-03-25T00:00:00.000Z"),
          status: "CANCELLED",
        },
      }),
    );
    assert.equal(await run(new Date("2031-03-24T12:00:00.000Z")), 0);
  });

  test("what is created on its own day is still reminded, by the Indian calendar", async () => {
    const day = (d) => new Date(`2032-05-${d}T00:00:00.000Z`);
    await db(async (prisma) => {
      const { id: statusId } = await reminderStatus(prisma, "rem-open");
      for (const d of ["09", "10", "11", "12"])
        await prisma.task.create({
          data: {
            title: `day ${d}`,
            dueDate: day(d),
            societyId: A,
            statusId,
            assignees: { create: [{ userId: ids.chairA }] },
          },
        });
      for (const [title, time] of [
        ["begun", "09:00"],
        ["tonight", "18:00"],
        ["untimed", ""],
      ])
        await prisma.event.create({
          data: {
            societyId: A,
            title,
            time,
            date: day("10"),
            eventType: "Workshop",
            participants: 1,
            description: "x",
            registrations: { create: [{ userId: ids.memberA }] },
          },
        });
    });
    const told = async (key) =>
      ((await saved())[key] || []).map((n) => n.message).sort();

    // 11:30 in India on the 10th: today and tomorrow, but not what has begun.
    await run(new Date("2032-05-10T06:00:00.000Z"));
    assert.deepEqual(await told("chairA"), [
      '"day 10" is due on 10 May',
      '"day 11" is due on 11 May',
    ]);
    assert.deepEqual(await told("memberA"), [
      '"tonight" is on 10 May at 18:00',
      '"untimed" is on 10 May',
    ]);
    // Still the 10th in London, already 00:30 on the 11th in India.
    await db((prisma) => prisma.notification.deleteMany());
    await run(new Date("2032-05-10T19:00:00.000Z"));
    assert.deepEqual(await told("chairA"), ['"day 12" is due on 12 May']);
    assert.deepEqual(await told("memberA"), []);
  });

  test("cleanup removes only read notifications older than 90 days", async () => {
    const at = (days) => new Date(now.getTime() - days * DAY);
    const row = (title, isRead, createdAt) => ({
      userId: ids.memberA,
      title,
      message: "m",
      isRead,
      createdAt,
    });
    await db((prisma) =>
      prisma.notification.createMany({
        data: [
          row("old read", true, at(91)),
          row("old unread", false, at(91)),
          row("new read", true, at(89)),
        ],
      }),
    );
    await db((prisma) => deleteOldNotifications({ db: prisma, now }));
    assert.deepEqual((await saved()).memberA.map((n) => n.title).sort(), [
      "new read",
      "old unread",
    ]);
  });
});

describe("the notifications page", () => {
  const rowsFor = (key, count, type = "event") =>
    Array.from({ length: count }, (_, i) => ({
      userId: ids[key],
      type,
      title: `${type}-${i}`,
      message: "m",
      isRead: i % 2 === 1,
      createdAt: new Date(Date.now() - (i + 1) * 60000),
    }));
  const fill = () =>
    db((prisma) =>
      prisma.notification.createMany({
        data: [
          ...rowsFor("memberA", 5),
          ...rowsFor("memberA", 2, "reply"),
          ...rowsFor("chairB", 3),
        ],
      }),
    );
  const list = async (query) =>
    (await call("memberA", "GET", `/notifications${query}`)).body;
  const bulk = (body) => call("memberA", "POST", "/notifications/bulk", body);

  test("pages and filters", async () => {
    await fill();
    const first = await list("?page=1&limit=3");
    const last = await list("?page=3&limit=3");
    assert.equal(first.meta.totalItems, 7);
    assert.equal(first.meta.totalPages, 3);
    assert.deepEqual([first.data.length, last.data.length], [3, 1]);
    assert.equal(first.unreadCount, 4);
    assert.equal((await list("?status=unread")).data.length, 4);
    assert.equal((await list("?type=reply&status=read")).data.length, 1);
    assert.equal((await list("?limit=100000")).meta.limit, 100);
    for (const query of ["?status=x", "?type=x"])
      assert.equal(
        (await call("memberA", "GET", `/notifications${query}`)).status,
        400,
        query,
      );
  });

  test("chosen ones are changed, and never someone else's", async () => {
    await fill();
    const map = await saved();
    const mine = map.memberA.filter((n) => !n.isRead).map((n) => n.id);
    const others = map.chairB.map((n) => n.id);
    const read = await bulk({ action: "read", ids: [...mine, ...others] });
    assert.deepEqual(read.body.data, { count: 4 });
    const unread = await bulk({ action: "unread", ids: [mine[0]] });
    assert.deepEqual(unread.body.data, { count: 1 });
    const gone = await bulk({ action: "delete", ids: [...mine, ...others] });
    assert.deepEqual(gone.body.data, { count: 4 });
    const after = await saved();
    assert.equal(after.memberA.length, 3);
    assert.deepEqual(after.chairB, map.chairB);
  });

  test("all follows the filter and stops at what the page showed", async () => {
    await fill();
    const { asOf } = await list("");
    await db((prisma) =>
      prisma.notification.create({
        data: {
          userId: ids.memberA,
          type: "event",
          title: "arrived later",
          message: "m",
          createdAt: new Date(Date.now() + 1000),
        },
      }),
    );
    const picked = await ok(
      "memberA",
      "GET",
      `/notifications/ids?type=event&status=unread&upTo=${asOf}`,
    );
    const res = await bulk({ action: "delete", ids: picked });
    assert.deepEqual(res.body.data, { count: 3 });
    const left = (await saved()).memberA;
    assert.equal(left.length, 5);
    assert.ok(left.some((n) => n.title === "arrived later"));
    assert.equal((await saved()).chairB.length, 3);
  });

  test("a malformed request changes nothing", async () => {
    await fill();
    const id = (await saved()).memberA[0].id;
    for (const body of [
      {},
      { action: "drop", ids: [id] },
      { action: "delete" },
      { action: "delete", ids: [] },
      { action: "delete", ids: id },
      { action: "delete", ids: [{ not: id }] },
      { action: "delete", ids: ["nope"] },
      { action: "delete", ids: Array(5001).fill(id) },
      { action: "delete", all: true },
    ])
      assert.equal((await bulk(body)).status, 400, JSON.stringify(body));
    assert.equal((await saved()).memberA.length, 7);
    for (const query of ["status=no", "type=nope", "upTo=yesterday"]) {
      const res = await call("memberA", "GET", `/notifications/ids?${query}`);
      assert.equal(res.status, 400, query);
    }
  });
});

describe("reading and live delivery", () => {
  test("the owner gets the live event and the read event; nobody else does", async () => {
    const connect = async (key) => {
      const result = await sockets.connect(target.baseUrl, {
        token: await tokenFor(key),
      });
      assert.equal(result.ok, true, result.error);
      return result.client;
    };
    const [mine, mySecondTab, other] = await Promise.all([
      connect("memberA"),
      connect("memberA"),
      connect("chairB"),
    ]);
    const live = mine.waitFor("notification:new");
    const liveSecond = mySecondTab.waitFor("notification:new");
    await ok("chairA", "POST", "/announcements", {
      title: "Live",
      message: "Body",
      targetAudience: "SOCIETY",
      societyId: A,
    });
    const event = await live;
    assert.equal((await liveSecond).id, event.id);

    const list = await call("memberA", "GET", "/notifications");
    assert.equal(list.body.unreadCount, 1);
    assert.deepEqual(list.body.data[0], event, "live and stored agree");

    const stranger = `/notifications/${event.id}/read`;
    assert.equal((await call("chairB", "PATCH", stranger)).status, 404);
    assert.equal(
      (await call("memberA", "GET", "/notifications")).body.unreadCount,
      1,
    );

    const read = mySecondTab.waitFor("notification:read");
    await ok("memberA", "PATCH", stranger);
    assert.deepEqual(await read, { id: event.id });

    const readAll = mySecondTab.waitFor(
      "notification:read",
      (e) => e.id === null,
    );
    const res = await call("memberA", "PATCH", "/notifications/read-all");
    assert.equal(res.status, 200);
    await readAll;

    const leaked = await other.collect("notification:new", () => true, 300, 0);
    assert.deepEqual(leaked, []);
    assert.deepEqual(
      await other.collect("notification:read", () => true, 0, 0),
      [],
    );
  });

  test("read-all touches only the caller's own", async () => {
    await ok("admin", "POST", "/announcements", {
      title: "All",
      message: "Body",
      targetAudience: "ALL",
    });
    await call("memberA", "PATCH", "/notifications/read-all");
    const map = await saved();
    assert.equal(map.memberA[0].isRead, true);
    assert.equal(map.chairA[0].isRead, false);
  });
});
