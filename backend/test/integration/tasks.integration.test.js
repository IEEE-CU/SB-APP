"use strict";

/**
 * The task system over HTTP (routes/tasks.js, services/tasks/*).
 *
 *   - shared tasks follow the unit's Community Hub permissions; private tasks belong to
 *     their creator alone, administrators included;
 *   - subtasks are one level deep, blockers never form a loop;
 *   - a unit always keeps an open and a done status;
 *   - attached files are reachable only through a task the caller may see.
 *
 * Fixtures: chairA / chairB run units A / B, memberA may view and create in A, the admin
 * reaches every unit, loner has no unit at all.
 *
 * Needs a running harness: TEST_BASE_URL + TEST_READY_FILE (helpers/target.js).
 */

const { test, describe, before } = require("node:test");
const assert = require("node:assert/strict");

const { requireHarnessTarget, withDatabase } = require("./helpers/target");
const { createSession } = require("./helpers/session");

const target = requireHarnessTarget();
const session = createSession(target);
const { users, societies } = target.ready.fixtures;
const A = societies.A.id;
const B = societies.B.id;
const MISSING = "5f5f5f5f-5f5f-4f5f-8f5f-5f5f5f5f5f5f";

const RUN = Date.now();
let counter = 0;
const unique = (label) => `${label}-${RUN}-${++counter}`;

const call = (who, method, route, body) =>
  session.request(who, method, `/tasks${route}`, body ? { body } : {});

/** The request answered `status`; returns the body. */
async function expect(status, pending) {
  const res = await pending;
  assert.equal(res.status, status, res.text.slice(0, 300));
  return res.body;
}

const make = async (who, fields = {}) =>
  (
    await expect(
      201,
      call(who, "POST", "", {
        title: unique("task"),
        societyId: A,
        isPrivate: false,
        ...fields,
      }),
    )
  ).data;
const read = async (who, id) =>
  (await expect(200, call(who, "GET", `/${id}`))).data;
const patch = async (who, id, body) =>
  (await expect(200, call(who, "PATCH", `/${id}`, body))).data;
const visible = async (who, query = "") =>
  (await expect(200, call(who, "GET", query))).data.map((t) => t.id);
const statusesOf = async (unit, who = "admin") =>
  (await expect(200, call(who, "GET", `/meta?societyId=${unit}`))).data
    .statuses;
const statusNamed = async (unit, name) =>
  (await statusesOf(unit)).find((s) => s.name === name);
const db = (work) => withDatabase(target, work);

const attach = async (who, id, name, contents, type = "text/plain") => {
  const form = new FormData();
  form.append("file", new Blob([contents], { type }), name);
  return session.request(who, "POST", `/tasks/${id}/attachments`, {
    raw: form,
  });
};

describe("who sees and changes a shared task", () => {
  let task;
  before(async () => {
    task = await make("chairA", { assignees: [users.memberA.id] });
  });

  test("anonymous callers get 401 everywhere", async () => {
    for (const [method, route] of [
      ["GET", ""],
      ["GET", "/my"],
      ["GET", "/meta"],
      ["GET", `/${task.id}`],
      ["POST", ""],
      ["DELETE", `/${task.id}`],
    ])
      await expect(401, call(null, method, route));
  });

  test("another unit cannot list, read, change, comment on or delete it", async () => {
    assert.ok(!(await visible("chairB")).includes(task.id));
    await expect(403, call("chairB", "GET", `?societyId=${A}`));
    await expect(403, call("chairB", "GET", `/meta?societyId=${A}`));
    await expect(403, call("chairB", "GET", `/${task.id}`));
    await expect(403, call("chairB", "PATCH", `/${task.id}`, { title: "x" }));
    await expect(403, call("chairB", "DELETE", `/${task.id}`));
    await expect(
      403,
      call("chairB", "POST", `/${task.id}/comments`, { body: "hi" }),
    );
    await expect(403, call("chairB", "POST", "", { title: "x", societyId: A }));
  });

  test("someone with no unit sees no shared task and cannot add one", async () => {
    assert.ok(!(await visible("loner")).includes(task.id));
    await expect(403, call("loner", "GET", `/${task.id}`));
    await expect(403, call("loner", "POST", "", { title: "x", societyId: A }));
    await expect(403, call("loner", "POST", "", { title: "x" }));
  });

  test("the administrator reads and changes every unit's tasks", async () => {
    assert.ok((await visible("admin")).includes(task.id));
    const got = await read("admin", task.id);
    assert.equal(got.can.edit, true);
    assert.equal(got.can.delete, true);
  });

  test("an assignee who may not edit can move it, but not rewrite or delete it", async () => {
    const got = await read("memberA", task.id);
    assert.deepEqual(
      {
        edit: got.can.edit,
        contribute: got.can.contribute,
        delete: got.can.delete,
      },
      { edit: false, contribute: true, delete: false },
    );
    const progress = await statusNamed(A, "In progress");
    const moved = await patch("memberA", task.id, { statusId: progress.id });
    assert.equal(moved.status.name, "In progress");
    for (const body of [
      { title: "mine now" },
      { assignees: [] },
      { dueDate: "2030-01-01" },
      { statusId: progress.id, priority: "LOW" },
      { listId: null },
      { blockedBy: [] },
    ])
      await expect(403, call("memberA", "PATCH", `/${task.id}`, body));
    await expect(403, call("memberA", "DELETE", `/${task.id}`));
  });

  test("a member who is not assigned may comment but not move it", async () => {
    const other = await make("chairA");
    const done = await statusNamed(A, "Done");
    await expect(
      403,
      call("memberA", "PATCH", `/${other.id}`, { statusId: done.id }),
    );
    await expect(
      201,
      call("memberA", "POST", `/${other.id}/comments`, { body: "noted" }),
    );
  });

  test("the creator keeps control of what they created", async () => {
    const own = await make("memberA");
    await patch("memberA", own.id, { title: "changed", priority: "URGENT" });
    await expect(200, call("memberA", "DELETE", `/${own.id}`));
    await expect(404, call("memberA", "GET", `/${own.id}`));
  });

  test("only people who can see the unit may be assigned", async () => {
    for (const id of [users.chairB.id, users.loner.id, MISSING])
      await expect(
        400,
        call("chairA", "POST", "", {
          title: "x",
          societyId: A,
          assignees: [id],
        }),
      );
  });
});

describe("private tasks", () => {
  let secret;
  before(async () => {
    secret = await make("memberA", {
      isPrivate: true,
      title: unique("secret"),
    });
  });

  test("belongs to its creator alone, whatever the other person's role", async () => {
    assert.deepEqual(
      secret.assignees.map((a) => a.id),
      [users.memberA.id],
    );
    for (const who of ["chairA", "admin", "chairB"]) {
      assert.ok(!(await visible(who)).includes(secret.id), who);
      await expect(404, call(who, "GET", `/${secret.id}`));
      await expect(404, call(who, "PATCH", `/${secret.id}`, { title: "x" }));
      await expect(404, call(who, "DELETE", `/${secret.id}`));
    }
    assert.ok((await visible("memberA")).includes(secret.id));
  });

  test("leaves no audit entry and notifies nobody", async () => {
    await patch("memberA", secret.id, { title: "still secret" });
    const rows = await db((prisma) =>
      Promise.all([
        prisma.auditLog.count({
          where: {
            details: { path: ["route"], equals: `/tasks/${secret.id}` },
          },
        }),
        prisma.notification.count({
          where: { link: `/tasks?task=${secret.id}` },
        }),
      ]),
    );
    assert.deepEqual(rows, [0, 0]);
  });

  test("cannot be given to others or put in a list", async () => {
    const list = (
      await expect(
        201,
        call("chairA", "POST", "/lists", {
          societyId: A,
          name: unique("list"),
        }),
      )
    ).data;
    await expect(
      400,
      call("memberA", "PATCH", `/${secret.id}`, {
        assignees: [users.chairA.id],
      }),
    );
    await expect(
      400,
      call("memberA", "PATCH", `/${secret.id}`, { listId: list.id }),
    );
  });

  test("can be shared once, and not taken back", async () => {
    const task = await make("memberA", { isPrivate: true });
    assert.equal((await read("memberA", task.id)).can.share, true);
    await patch("memberA", task.id, { isPrivate: false });
    assert.ok((await visible("chairA")).includes(task.id));
    await expect(
      400,
      call("memberA", "PATCH", `/${task.id}`, { isPrivate: true }),
    );
  });

  test("someone with a unit but no permissions still keeps their own list", async () => {
    const mine = (await expect(200, call("loner", "GET", "/my"))).data;
    assert.ok(Array.isArray(mine));
  });
});

describe("input edge cases", () => {
  test("bad values are refused with 400 and nothing is stored", async () => {
    const before = await db((prisma) => prisma.task.count());
    for (const fields of [
      { title: "" },
      { title: "   " },
      { title: 5 },
      { title: { $ne: null } },
      { title: "x".repeat(201) },
      { title: "ok", priority: "SOON" },
      { title: "ok", dueDate: "2030-02-30" },
      { title: "ok", dueDate: "1800-01-01" },
      { title: "ok", dueDate: "tomorrow" },
      { title: "ok", statusId: "nope" },
      { title: "ok", statusId: MISSING },
      { title: "ok", listId: MISSING },
      { title: "ok", parentId: "x" },
      { title: "ok", assignees: "me" },
      { title: "ok", assignees: [1] },
      { title: "ok", isPrivate: "yes" },
      { title: "ok", blockedBy: [MISSING] },
    ])
      await expect(
        400,
        call("chairA", "POST", "", { societyId: A, ...fields }),
      );
    await expect(
      404,
      call("admin", "POST", "", { title: "x", societyId: MISSING }),
    );
    assert.equal(await db((prisma) => prisma.task.count()), before);
  });

  test("a title keeps unicode and markup as plain text, without null bytes", async () => {
    const task = await make("chairA", {
      title: "  <b>déjà\u0000 vu</b> 🚀  ",
    });
    assert.equal(task.title, "<b>déjà vu</b> 🚀");
  });

  test("bad ids are 400, unknown ids 404", async () => {
    await expect(400, call("chairA", "GET", "/123"));
    await expect(400, call("chairA", "DELETE", "/lists/abc"));
    await expect(404, call("chairA", "GET", `/${MISSING}`));
    await expect(404, call("chairA", "DELETE", `/lists/${MISSING}`));
    await expect(404, call("chairA", "DELETE", `/statuses/${MISSING}`));
  });

  test("bad list filters are 400; search treats wildcards as text", async () => {
    await expect(400, call("chairA", "GET", "?listId=abc"));
    await expect(400, call("chairA", "GET", "?dueFrom=never"));
    const hit = await make("chairA", { title: unique("50%_done") });
    assert.deepEqual(
      await visible("chairA", `?q=${encodeURIComponent(hit.title)}`),
      [hit.id],
    );
    assert.deepEqual(await visible("chairA", "?q=%25zzz"), []);
  });

  test("due date filters include both ends", async () => {
    const task = await make("chairA", { dueDate: "2031-03-15" });
    assert.deepEqual(
      await visible("chairA", "?dueFrom=2031-03-15&dueTo=2031-03-15"),
      [task.id],
    );
  });
});

describe("subtasks and blockers", () => {
  test("one level of subtasks, in the parent's list and unit", async () => {
    const parent = await make("chairA");
    const child = await make("chairA", { parentId: parent.id });
    await expect(
      400,
      call("chairA", "POST", "", {
        title: "x",
        societyId: A,
        parentId: child.id,
      }),
    );
    await expect(
      400,
      call("chairA", "PATCH", `/${parent.id}`, { parentId: parent.id }),
    );
    const other = await make("chairA");
    await expect(
      400,
      call("chairA", "PATCH", `/${parent.id}`, { parentId: other.id }),
    );
    await expect(
      400,
      call("admin", "POST", "", {
        title: "x",
        societyId: B,
        parentId: parent.id,
      }),
    );
    assert.equal((await read("chairA", parent.id)).subtaskCount, 1);

    const list = (
      await expect(
        201,
        call("chairA", "POST", "/lists", {
          societyId: A,
          name: unique("list"),
        }),
      )
    ).data;
    await expect(
      400,
      call("chairA", "PATCH", `/${child.id}`, { listId: list.id }),
    );
    await patch("chairA", parent.id, { listId: list.id });
    assert.equal((await read("chairA", child.id)).listId, list.id);
  });

  test("deleting a parent removes its subtasks", async () => {
    const parent = await make("chairA");
    const child = await make("chairA", { parentId: parent.id });
    await expect(200, call("chairA", "DELETE", `/${parent.id}`));
    await expect(404, call("chairA", "GET", `/${child.id}`));
  });

  test("blockers never loop, stay in the unit, and clear when finished", async () => {
    const [one, two, three] = [
      await make("chairA"),
      await make("chairA"),
      await make("chairA"),
    ];
    await patch("chairA", two.id, { blockedBy: [one.id] });
    await patch("chairA", three.id, { blockedBy: [two.id] });
    for (const [task, blocker] of [
      [one, one],
      [one, two],
      [one, three],
    ])
      await expect(
        400,
        call("chairA", "PATCH", `/${task.id}`, { blockedBy: [blocker.id] }),
      );
    const foreign = await make("chairB", { societyId: B });
    await expect(
      400,
      call("chairA", "PATCH", `/${one.id}`, { blockedBy: [foreign.id] }),
    );

    assert.equal((await read("chairA", two.id)).blocked, true);
    await patch("chairA", one.id, {
      statusId: (await statusNamed(A, "Done")).id,
    });
    assert.equal((await read("chairA", two.id)).blocked, false);

    await expect(200, call("chairA", "DELETE", `/${one.id}`));
    assert.deepEqual((await read("chairA", two.id)).blockedBy, []);
  });

  test("two people blocking each other at once cannot both succeed", async () => {
    const [one, two] = [await make("chairA"), await make("chairA")];
    const answers = await Promise.all([
      call("chairA", "PATCH", `/${one.id}`, { blockedBy: [two.id] }),
      call("admin", "PATCH", `/${two.id}`, { blockedBy: [one.id] }),
    ]);
    assert.deepEqual(answers.map((r) => r.status).sort(), [200, 400]);
  });
});

describe("moving and ordering", () => {
  test("done stamps completedAt and reopening clears it; history says so", async () => {
    const task = await make("chairA");
    const done = await statusNamed(A, "Done");
    const todo = await statusNamed(A, "To do");
    const finished = await patch("chairA", task.id, { statusId: done.id });
    assert.equal(finished.completed, true);
    assert.ok(finished.completedAt);
    const reopened = await patch("chairA", task.id, { statusId: todo.id });
    assert.equal(reopened.completedAt, null);
    const lines = (await read("chairA", task.id)).activity.map((a) => a.text);
    assert.deepEqual(lines, [
      "moved it to To do",
      "moved it to Done",
      "created the task",
    ]);
  });

  test("a task can be placed before another in its column", async () => {
    const review = await statusNamed(A, "In review");
    const made = [];
    for (let i = 0; i < 3; i += 1)
      made.push(await make("chairA", { statusId: review.id }));
    await patch("chairA", made[2].id, { beforeId: made[0].id });
    const column = (await expect(200, call("chairA", "GET", ""))).data
      .filter((t) => made.some((m) => m.id === t.id))
      .sort((a, b) => a.position - b.position)
      .map((t) => t.id);
    assert.deepEqual(column, [made[2].id, made[0].id, made[1].id]);
  });

  test("a status of another unit is refused", async () => {
    const task = await make("chairA");
    const theirs = await statusNamed(B, "Done");
    await expect(
      400,
      call("chairA", "PATCH", `/${task.id}`, { statusId: theirs.id }),
    );
  });

  test("many tasks created at once all get their own position", async () => {
    const hold = await statusNamed(A, "On hold");
    const made = await Promise.all(
      Array.from({ length: 8 }, () => make("chairA", { statusId: hold.id })),
    );
    assert.equal(new Set(made.map((t) => t.position)).size, 8);
  });
});

describe("lists and statuses", () => {
  test("only someone who may edit the unit manages them", async () => {
    for (const who of ["memberA", "chairB", "loner"]) {
      await expect(
        403,
        call(who, "POST", "/lists", { societyId: A, name: "x" }),
      );
      await expect(
        403,
        call(who, "POST", "/statuses", { societyId: A, name: "x" }),
      );
    }
    const theirs = await statusNamed(B, "Done");
    await expect(
      404,
      call("chairA", "PATCH", `/statuses/${theirs.id}`, { name: "x" }),
    );
  });

  test("list names are unique in a unit, whatever the case", async () => {
    const name = unique("list");
    const post = (who, societyId, n) =>
      call(who, "POST", "/lists", { societyId, name: n });
    await expect(201, post("chairA", A, name));
    await expect(409, post("chairA", A, name.toUpperCase()));
    const other = (await expect(201, post("chairA", A, unique("list")))).data;
    await expect(409, call("chairA", "PATCH", `/lists/${other.id}`, { name }));
    // Saving a list under its own name is not a clash.
    await expect(
      200,
      call("chairA", "PATCH", `/lists/${other.id}`, { name: other.name }),
    );
    await expect(201, post("chairB", B, name));
  });

  test("removing a list keeps its tasks", async () => {
    const list = (
      await expect(
        201,
        call("chairA", "POST", "/lists", {
          societyId: A,
          name: unique("list"),
        }),
      )
    ).data;
    const task = await make("chairA", { listId: list.id });
    await expect(200, call("chairA", "DELETE", `/lists/${list.id}`));
    assert.equal((await read("chairA", task.id)).listId, null);
  });

  test("status names are unique, colours checked, and removal moves the tasks", async () => {
    const name = unique("s").slice(0, 40);
    const status = (
      await expect(
        201,
        call("chairA", "POST", "/statuses", {
          societyId: A,
          name,
          color: "#123456",
        }),
      )
    ).data;
    await expect(
      409,
      call("chairA", "POST", "/statuses", {
        societyId: A,
        name: name.toUpperCase(),
      }),
    );
    await expect(
      400,
      call("chairA", "PATCH", `/statuses/${status.id}`, { color: "red" }),
    );
    await expect(
      400,
      call("chairA", "PATCH", `/statuses/${status.id}`, { position: -1 }),
    );
    const task = await make("chairA", { statusId: status.id });
    await expect(400, call("chairA", "DELETE", `/statuses/${status.id}`));
    await expect(
      400,
      call("chairA", "DELETE", `/statuses/${status.id}?moveTo=${status.id}`),
    );
    const done = await statusNamed(A, "Done");
    await expect(
      200,
      call("chairA", "DELETE", `/statuses/${status.id}?moveTo=${done.id}`),
    );
    const moved = await read("chairA", task.id);
    assert.equal(moved.statusId, done.id);
    assert.ok(moved.completedAt);
  });

  test("the last done or open status cannot be removed or recategorised", async () => {
    const done = await statusNamed(B, "Done");
    await expect(
      400,
      call("chairB", "PATCH", `/statuses/${done.id}`, { category: "open" }),
    );
    await expect(400, call("chairB", "DELETE", `/statuses/${done.id}`));
    assert.equal((await statusNamed(B, "Done")).category, "done");
  });

  test("a list cannot point at another unit's event", async () => {
    const event = await db((prisma) =>
      prisma.event.create({
        data: {
          title: unique("event"),
          societyId: B,
          date: new Date("2031-01-01"),
          eventType: "Workshop",
          participants: 1,
          description: "x",
        },
      }),
    );
    await expect(
      400,
      call("chairA", "POST", "/lists", {
        societyId: A,
        name: "x",
        eventId: event.id,
      }),
    );
  });
});

describe("checklist, comments and mentions", () => {
  test("items are added, ticked and removed, only on their own task", async () => {
    const task = await make("chairA");
    const other = await make("chairA");
    const item = (
      await expect(
        201,
        call("chairA", "POST", `/${task.id}/checklist`, { text: "one" }),
      )
    ).data;
    await expect(
      404,
      call("chairA", "PATCH", `/${other.id}/checklist/${item.id}`, {
        done: true,
      }),
    );
    await expect(
      400,
      call("chairA", "POST", `/${task.id}/checklist`, { text: " " }),
    );
    await expect(
      403,
      call("memberA", "PATCH", `/${task.id}/checklist/${item.id}`, {
        done: true,
      }),
    );
    await expect(
      200,
      call("chairA", "PATCH", `/${task.id}/checklist/${item.id}`, {
        done: true,
      }),
    );
    assert.equal((await read("chairA", task.id)).checklistDone, 1);
    await expect(
      200,
      call("chairA", "DELETE", `/${task.id}/checklist/${item.id}`),
    );
    assert.equal((await read("chairA", task.id)).checklistCount, 0);
  });

  test("mentions notify only people who can see the unit, once each", async () => {
    const task = await make("chairA", { assignees: [users.memberA.id] });
    await expect(
      201,
      call("chairA", "POST", `/${task.id}/comments`, {
        body: "look",
        mentions: [users.memberA.id, users.chairB.id, users.chairA.id],
      }),
    );
    const rows = await db((prisma) =>
      prisma.notification.findMany({
        where: {
          link: `/tasks?task=${task.id}`,
          type: { in: ["mention", "reply"] },
        },
      }),
    );
    assert.deepEqual(
      rows.map((r) => [r.userId, r.type]),
      [[users.memberA.id, "mention"]],
    );
  });

  test("a comment is deleted by its author or someone who may delete the task", async () => {
    const task = await make("chairA");
    const byChair = (
      await expect(
        201,
        call("chairA", "POST", `/${task.id}/comments`, { body: "a" }),
      )
    ).data;
    const byMember = (
      await expect(
        201,
        call("memberA", "POST", `/${task.id}/comments`, { body: "b" }),
      )
    ).data;
    await expect(
      403,
      call("memberA", "DELETE", `/${task.id}/comments/${byChair.id}`),
    );
    await expect(
      200,
      call("chairA", "DELETE", `/${task.id}/comments/${byMember.id}`),
    );
    await expect(
      404,
      call("chairA", "DELETE", `/${task.id}/comments/${byMember.id}`),
    );
    await expect(
      400,
      call("chairA", "POST", `/${task.id}/comments`, {
        body: "x".repeat(5001),
      }),
    );
  });
});

describe("attachments", () => {
  let task;
  before(async () => {
    task = await make("chairA");
  });

  test("a file round-trips and is served only as a download", async () => {
    const res = await attach(
      "chairA",
      task.id,
      "../../Ünit <plan>.html",
      "<script>alert(1)</script>",
      "text/html",
    );
    assert.equal(res.status, 201, res.text.slice(0, 200));
    const file = res.body.data;
    assert.equal(file.fileName, "Ünit <plan>.html");
    assert.equal(file.blobName, undefined);

    const url = `${target.baseUrl}/api/v1/tasks/${task.id}/attachments/${file.id}`;
    const token = await session.tokenFor("chairA");
    const got = await fetch(url, {
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(got.status, 200);
    assert.equal(got.headers.get("content-type"), "application/octet-stream");
    assert.match(got.headers.get("content-disposition"), /^attachment/);
    assert.equal(got.headers.get("x-content-type-options"), "nosniff");
    assert.equal(await got.text(), "<script>alert(1)</script>");

    const anonymous = await fetch(url);
    assert.equal(anonymous.status, 401);
    await expect(
      403,
      call("chairB", "GET", `/${task.id}/attachments/${file.id}`),
    );
    const elsewhere = await make("chairB", { societyId: B });
    await expect(
      404,
      call("chairB", "GET", `/${elsewhere.id}/attachments/${file.id}`),
    );
    await expect(
      403,
      call("memberA", "DELETE", `/${task.id}/attachments/${file.id}`),
    );
    await expect(
      200,
      call("chairA", "DELETE", `/${task.id}/attachments/${file.id}`),
    );
    await expect(
      404,
      call("chairA", "GET", `/${task.id}/attachments/${file.id}`),
    );
  });

  test("empty, oversized, missing and unauthorised uploads are refused", async () => {
    assert.equal((await attach("chairA", task.id, "e.txt", "")).status, 400);
    assert.equal(
      (await attach("chairA", task.id, "big.bin", Buffer.alloc(10485761)))
        .status,
      413,
    );
    await expect(400, call("chairA", "POST", `/${task.id}/attachments`));
    assert.equal((await attach("chairB", task.id, "a.txt", "a")).status, 403);
    assert.equal((await attach("memberA", task.id, "a.txt", "a")).status, 403);
  });

  test("a task holds at most twenty files", async () => {
    const full = await make("chairA");
    for (let i = 0; i < 20; i += 1)
      assert.equal(
        (await attach("chairA", full.id, `${i}.txt`, "x")).status,
        201,
      );
    assert.equal((await attach("chairA", full.id, "21.txt", "x")).status, 400);
    await expect(200, call("chairA", "DELETE", `/${full.id}`));
  });
});

describe("my work", () => {
  test("shows my open private and assigned tasks, nobody else's", async () => {
    const assigned = await make("chairA", { assignees: [users.memberA.id] });
    const private_ = await make("memberA", { isPrivate: true });
    const notMine = await make("chairA", { assignees: [users.chairA.id] });
    const finished = await make("memberA", {
      isPrivate: true,
      statusId: (await statusNamed(A, "Done")).id,
    });
    const ids = (await expect(200, call("memberA", "GET", "/my"))).data.map(
      (t) => t.id,
    );
    assert.ok(ids.includes(assigned.id));
    assert.ok(ids.includes(private_.id));
    assert.ok(!ids.includes(notMine.id));
    assert.ok(!ids.includes(finished.id));
  });

  test("drops assigned work once the role may no longer view the hub", async () => {
    const task = await make("chairA", { assignees: [users.memberA.id] });
    const access = (from, to) =>
      db((prisma) =>
        prisma.rolePermission.updateMany({
          where: {
            accessLevel: from,
            permission: { key: "community_hub:view" },
            role: { appointments: { some: { userId: users.memberA.id } } },
          },
          data: { accessLevel: to },
        }),
      );
    assert.equal((await access("limited_own_scope", "none")).count, 1);
    try {
      const ids = (await expect(200, call("memberA", "GET", "/my"))).data.map(
        (t) => t.id,
      );
      assert.ok(!ids.includes(task.id));
    } finally {
      await access("none", "limited_own_scope");
    }
  });
});

describe("society policy for private tasks", () => {
  const add = (who, body) =>
    call(who, "POST", "", { isPrivate: true, ...body });

  test("it goes into your own unit; another unit is refused", async () => {
    const mine = (await expect(201, add("chairA", { title: "p" }))).data;
    assert.equal(mine.societyId, A);
    const empty = await expect(
      201,
      add("chairA", { title: "p", societyId: "" }),
    );
    assert.equal(empty.data.societyId, A);
    for (const [who, societyId] of [
      ["chairA", B],
      ["chairB", A],
      ["memberA", B],
    ]) {
      const res = await expect(403, add(who, { title: "p", societyId }));
      assert.equal(res.message, "Access restricted to your own society");
    }
  });

  test("malformed ids are 400, unknown ones 404", async () => {
    for (const societyId of [
      "x",
      [A],
      { $ne: null },
      12345,
      true,
      A.toUpperCase(),
    ])
      await expect(400, add("chairA", { title: "p", societyId }));
    for (const who of ["chairA", "loner", "admin"])
      await expect(404, add(who, { title: "p", societyId: MISSING }));
  });

  test("no unit means no tasks, and administrators must name one", async () => {
    for (const body of [{}, { societyId: A }]) {
      const res = await expect(403, add("loner", { title: "p", ...body }));
      assert.equal(res.message, "You must belong to a society to create tasks");
    }
    const res = await expect(400, add("admin", { title: "p" }));
    assert.equal(res.message, "Society ID is required");
  });
});

describe("protected fields", () => {
  const claims = {
    id: MISSING,
    createdById: users.chairB.id,
    userId: users.chairB.id,
    completedAt: "2001-01-01T00:00:00.000Z",
    createdAt: "2001-01-01T00:00:00.000Z",
    position: 9999,
    completed: true,
    role: "ADMIN",
    isAdmin: true,
  };
  const protectedOf = (row) => [
    row.id,
    row.societyId,
    row.createdById,
    row.completedAt,
    row.createdAt.toISOString(),
    row.position,
  ];
  const stored = (id) =>
    db((prisma) => prisma.task.findUnique({ where: { id } }));

  test("cannot be set on create", async () => {
    const task = await make("chairA", claims);
    const row = await stored(task.id);
    assert.notEqual(row.id, MISSING);
    assert.equal(row.createdById, users.chairA.id);
    assert.equal(row.completedAt, null);
    assert.notEqual(row.position, 9999);
    assert.equal(row.createdAt.getFullYear() > 2001, true);
  });

  test("cannot be changed afterwards, and prototype keys do nothing", async () => {
    const task = await make("chairA");
    const before = await stored(task.id);
    await patch("chairA", task.id, { ...claims, societyId: B });
    assert.deepEqual(protectedOf(await stored(task.id)), protectedOf(before));

    const raw = `{"__proto__":{"createdById":"${users.chairB.id}"},"$set":{"societyId":"${B}"},"title":"kept"}`;
    const res = await session.request("chairA", "PUT", `/tasks/${task.id}`, {
      raw,
      headers: { "Content-Type": "application/json" },
    });
    assert.equal(res.status, 200, res.text.slice(0, 200));
    const after = await stored(task.id);
    assert.equal(after.title, "kept");
    assert.deepEqual(protectedOf(after), protectedOf(before));
    assert.equal((await target.api("/health")).status, 200);
  });
});

describe("what one person does never reaches into another's work", () => {
  const post = async (who, body) =>
    (await expect(201, call(who, "POST", "", { societyId: A, ...body }))).data;
  const column = async (who, societyId, category) =>
    (
      await expect(
        201,
        call(who, "POST", "/statuses", {
          societyId,
          name: unique("col").slice(-30),
          category,
        }),
      )
    ).data;

  test("sharing is asked for; a subtask follows its parent", async () => {
    const quiet = await post("chairA", { title: unique("quiet") });
    assert.equal(quiet.isPrivate, true);
    const open = await make("chairA");
    const child = await post("chairA", {
      title: unique("child"),
      parentId: open.id,
    });
    assert.equal(child.isPrivate, false);
    const under = await post("chairA", {
      title: unique("under"),
      parentId: quiet.id,
    });
    assert.equal(under.isPrivate, true);
  });

  test("deleting a parent keeps the subtasks the caller may not delete", async () => {
    const parent = await make("memberA");
    const theirs = await make("chairA", { parentId: parent.id });
    const own = await make("memberA", { parentId: parent.id });
    await expect(200, call("memberA", "DELETE", `/${parent.id}`));
    await expect(404, call("chairA", "GET", `/${own.id}`));
    assert.equal((await read("chairA", theirs.id)).parent, null);
  });

  test("changing or removing a status does not finish a private task", async () => {
    for (const how of ["recategorise", "delete"]) {
      const status = await column("chairA", A, "open");
      const secret = await post("memberA", {
        title: unique("secret"),
        statusId: status.id,
      });
      const done = await statusNamed(A, "Done");
      await expect(
        200,
        how === "delete"
          ? call("chairA", "DELETE", `/statuses/${status.id}?moveTo=${done.id}`)
          : call("chairA", "PATCH", `/statuses/${status.id}`, {
              category: "done",
            }),
      );
      const after = await read("memberA", secret.id);
      assert.equal(after.completedAt, null, how);
      assert.equal(after.status.category, "open", how);
      assert.notEqual(after.statusId, status.id, how);
    }
  });

  test("the only status of its kind holding a private task stays as it is", async () => {
    const only = (await statusesOf(B)).filter(
      (s) => s.category === "cancelled",
    );
    assert.equal(only.length, 1);
    await expect(
      201,
      call("chairB", "POST", "", {
        title: unique("secret"),
        statusId: only[0].id,
      }),
    );
    await expect(
      400,
      call("chairB", "PATCH", `/statuses/${only[0].id}`, { category: "open" }),
    );
  });

  test("my work brings the statuses its tasks can be moved between", async () => {
    const mine = await post("memberA", { title: unique("mine") });
    const body = await expect(200, call("memberA", "GET", "/my"));
    const own = body.statuses.filter((s) => s.societyId === mine.societyId);
    assert.ok(own.some((s) => s.category === "done"));
  });
});
