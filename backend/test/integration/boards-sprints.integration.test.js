"use strict";

/**
 * Boards (cards), sprints and milestones over HTTP on Postgres.
 *
 * What is pinned:
 *   - society scope: a caller outside the board's / sprint's society gets 403, never data;
 *   - input is type-checked (an object such as { set: "DONE" } is a 400, not a Prisma operator);
 *   - the update allow-list: channelId and unknown fields cannot be changed through PUT;
 *   - a card moved to DONE posts exactly one announcement, and only on the transition;
 *   - cards created at the same time in one column get distinct, increasing positions;
 *   - assignees, blockers, parents and projects must belong to the board / society.
 *
 * Needs a running harness: TEST_BASE_URL + TEST_READY_FILE (helpers/target.js).
 */

const { test, describe, before, after } = require("node:test");
const assert = require("node:assert/strict");

const { requireHarnessTarget, withDatabase } = require("./helpers/target");
const { createSession } = require("./helpers/session");

const target = requireHarnessTarget();
const session = createSession(target);
const { users, societies } = target.ready.fixtures;
const A = societies.A.id;
const B = societies.B.id;
const RUN = Date.now();
const MISSING = "5f5f5f5f-5f5f-4f5f-8f5f-5f5f5f5f5f5f";

const call = (key, method, route, body) =>
  session.request(key, method, route, body === undefined ? {} : { body });

let boardA;
let boardB;
const cleanup = { channels: [], sprints: [], milestones: [] };

before(async () => {
  const a = await call("chairA", "POST", "/channels", {
    name: `board-a-${RUN}`,
    societyId: A,
    type: "board",
  });
  assert.equal(a.status, 201, a.text.slice(0, 200));
  boardA = a.body.data.id;
  const b = await call("admin", "POST", "/channels", {
    name: `board-b-${RUN}`,
    societyId: B,
    type: "board",
  });
  assert.equal(b.status, 201, b.text.slice(0, 200));
  boardB = b.body.data.id;
  cleanup.channels.push(boardA, boardB);
});

after(async () => {
  await withDatabase(target, async (prisma) => {
    await prisma.sprint.deleteMany({
      where: { name: { startsWith: `sprint-${RUN}` } },
    });
    await prisma.milestone.deleteMany({
      where: { title: { startsWith: `milestone-${RUN}` } },
    });
    await prisma.channel.deleteMany({
      where: { id: { in: cleanup.channels } },
    });
  });
});

const newCard = async (key, board, body = {}) => {
  const res = await call(key, "POST", `/boards/${board}/cards`, {
    title: `card-${RUN}`,
    ...body,
  });
  assert.equal(res.status, 201, res.text.slice(0, 200));
  return res.body.data;
};

describe("cards: scope", () => {
  test("a member of society A reads and writes board A but gets 403 on board B", async () => {
    const card = await newCard("chairA", boardA);
    assert.equal(
      (await call("chairA", "GET", `/boards/${boardA}/cards`)).status,
      200,
    );
    assert.equal(
      (await call("chairA", "GET", `/boards/${boardB}/cards`)).status,
      403,
    );
    assert.equal(
      (await call("chairA", "POST", `/boards/${boardB}/cards`, { title: "x" }))
        .status,
      403,
    );
    const onB = await newCard("admin", boardB);
    assert.equal(
      (
        await call("chairA", "PUT", `/boards/cards/${onB.id}`, {
          title: "hijack",
        })
      ).status,
      403,
    );
    assert.equal(
      (await call("chairA", "DELETE", `/boards/cards/${onB.id}`)).status,
      403,
    );
    assert.equal(
      (await call("admin", "GET", `/boards/${boardB}/cards`)).body.data.some(
        (c) => c.id === onB.id,
      ),
      true,
    );
    assert.ok(card.id);
  });

  test("unauthenticated is 401; unknown and malformed ids are 404 / 400", async () => {
    assert.equal(
      (await call(null, "GET", `/boards/${boardA}/cards`)).status,
      401,
    );
    assert.equal(
      (await call("chairA", "GET", `/boards/${MISSING}/cards`)).status,
      404,
    );
    assert.equal(
      (await call("chairA", "GET", "/boards/not-an-id/cards")).status,
      400,
    );
    assert.equal(
      (await call("chairA", "PUT", `/boards/cards/${MISSING}`, {})).status,
      404,
    );
    assert.equal(
      (await call("chairA", "DELETE", "/boards/cards/nope")).status,
      400,
    );
  });
});

describe("cards: create and update", () => {
  test("defaults, assignees as user objects, and a title is required", async () => {
    const card = await newCard("chairA", boardA, {
      assignees: [users.chairA.id],
    });
    assert.equal(card.status, "TODO");
    assert.equal(card.priority, "MEDIUM");
    assert.equal(card.description, "");
    assert.deepEqual(
      card.assignees.map((a) => a.id),
      [users.chairA.id],
    );
    assert.equal(card.assignees[0].email, users.chairA.email);
    assert.equal(
      (await call("chairA", "POST", `/boards/${boardA}/cards`, {})).status,
      400,
    );
  });

  test("operator-shaped and wrongly typed values are 400", async () => {
    const card = await newCard("chairA", boardA);
    for (const body of [
      { status: { set: "DONE" } },
      { status: "FINISHED" },
      { priority: { set: "HIGH" } },
      { title: { set: "x" } },
      { order: "abc" },
      { dueDate: "not a date" },
      { assignees: "x" },
      { assignees: [{ id: users.chairA.id }] },
      { blockedBy: [card.id] },
    ]) {
      const res = await call("chairA", "PUT", `/boards/cards/${card.id}`, body);
      assert.equal(res.status, 400, JSON.stringify(body));
    }
    const create = await call("chairA", "POST", `/boards/${boardA}/cards`, {
      title: "t",
      status: { set: "DONE" },
    });
    assert.equal(create.status, 400);
  });

  test("channelId and unknown fields are ignored on update", async () => {
    const card = await newCard("chairA", boardA);
    const res = await call("chairA", "PUT", `/boards/cards/${card.id}`, {
      title: "renamed",
      channelId: boardB,
      id: MISSING,
      createdAt: "2000-01-01",
    });
    assert.equal(res.status, 200, res.text.slice(0, 200));
    assert.equal(res.body.data.title, "renamed");
    assert.equal(res.body.data.channelId, boardA);
    assert.equal(res.body.data.id, card.id);
    assert.notEqual(new Date(res.body.data.createdAt).getFullYear(), 2000);
  });

  test("assignees and blockers can be replaced and cleared", async () => {
    const one = await newCard("chairA", boardA);
    const two = await newCard("chairA", boardA);
    const set = await call("chairA", "PUT", `/boards/cards/${two.id}`, {
      blockedBy: [one.id],
      assignees: [users.chairA.id],
    });
    assert.equal(set.status, 200, set.text.slice(0, 200));
    assert.deepEqual(set.body.data.blockedBy, [one.id]);
    const cleared = await call("chairA", "PUT", `/boards/cards/${two.id}`, {
      blockedBy: [],
      assignees: [],
    });
    assert.deepEqual(cleared.body.data.blockedBy, []);
    assert.deepEqual(cleared.body.data.assignees, []);
  });

  test("blockers, parents, projects and assignees must belong to this board / society", async () => {
    const mine = await newCard("chairA", boardA);
    const theirs = await newCard("admin", boardB);
    for (const body of [
      { blockedBy: [theirs.id] },
      { parentCardId: theirs.id },
      { parentCardId: mine.id },
      { projectId: MISSING },
      { assignees: [MISSING] },
      { assignees: [users.chairB.id] },
    ]) {
      const res = await call("chairA", "PUT", `/boards/cards/${mine.id}`, body);
      assert.equal(res.status, 400, JSON.stringify(body));
    }
  });

  test("delete removes the card", async () => {
    const card = await newCard("chairA", boardA);
    assert.equal(
      (await call("chairA", "DELETE", `/boards/cards/${card.id}`)).status,
      200,
    );
    assert.equal(
      (await call("chairA", "DELETE", `/boards/cards/${card.id}`)).status,
      404,
    );
  });
});

describe("cards: ordering and the DONE announcement", () => {
  test("simultaneous creates in one column get distinct positions", async () => {
    const results = await Promise.all(
      Array.from({ length: 6 }, (_, i) =>
        call("chairA", "POST", `/boards/${boardA}/cards`, {
          title: `race-${RUN}-${i}`,
          status: "IN_REVIEW",
        }),
      ),
    );
    for (const r of results) assert.equal(r.status, 201, r.text.slice(0, 160));
    const orders = results.map((r) => r.body.data.order).sort((a, b) => a - b);
    assert.equal(new Set(orders).size, 6, `orders ${orders}`);
    assert.deepEqual(
      orders,
      [0, 1, 2, 3, 4, 5].map((n) => orders[0] + n),
    );
  });

  test("moving to DONE posts one announcement; saving again, or a non-DONE edit, posts none", async () => {
    const title = `done-${RUN}`;
    const card = await newCard("chairA", boardA, { title });
    const count = () =>
      withDatabase(target, (prisma) =>
        prisma.message.count({
          where: { channelId: boardA, body: { contains: title } },
        }),
      );
    assert.equal(await count(), 0);
    await call("chairA", "PUT", `/boards/cards/${card.id}`, {
      priority: "HIGH",
    });
    assert.equal(await count(), 0);
    const done = await call("chairA", "PUT", `/boards/cards/${card.id}`, {
      status: "DONE",
    });
    assert.equal(done.status, 200);
    assert.equal(await count(), 1);
    await call("chairA", "PUT", `/boards/cards/${card.id}`, { status: "DONE" });
    assert.equal(await count(), 1);
  });
});

describe("sprints and milestones", () => {
  const sprint = (over = {}) => ({
    name: `sprint-${RUN}`,
    goal: "g",
    startDate: "2030-01-01",
    endDate: "2030-01-14",
    ...over,
  });

  test("create, list newest first, update; societyId cannot be moved", async () => {
    const first = await call(
      "chairA",
      "POST",
      `/societies/${A}/roadmap/sprints`,
      sprint(),
    );
    assert.equal(first.status, 201, first.text.slice(0, 200));
    assert.equal(first.body.data.status, "planned");
    const second = await call(
      "chairA",
      "POST",
      `/societies/${A}/roadmap/sprints`,
      sprint({
        name: `sprint-${RUN}-later`,
        startDate: "2030-02-01",
        endDate: "2030-02-14",
      }),
    );
    const list = await call("chairA", "GET", `/societies/${A}/roadmap/sprints`);
    assert.equal(list.status, 200);
    const ids = list.body.data.map((s) => s.id);
    const secondAt = ids.indexOf(second.body.data.id);
    const firstAt = ids.indexOf(first.body.data.id);
    assert.ok(secondAt >= 0 && firstAt >= 0, "both sprints are listed");
    assert.ok(secondAt < firstAt);

    const upd = await call(
      "chairA",
      "PUT",
      `/societies/${A}/roadmap/sprints/${first.body.data.id}`,
      {
        status: "active",
        totalPoints: 13,
        societyId: B,
      },
    );
    assert.equal(upd.status, 200, upd.text.slice(0, 200));
    assert.equal(upd.body.data.status, "active");
    assert.equal(upd.body.data.totalPoints, 13);
    assert.equal(upd.body.data.societyId, A);
  });

  test("another society is 403; bad input is 400; unknown sprint is 404", async () => {
    assert.equal(
      (await call("chairA", "GET", `/societies/${B}/roadmap/sprints`)).status,
      403,
    );
    assert.equal(
      (
        await call(
          "chairA",
          "POST",
          `/societies/${B}/roadmap/sprints`,
          sprint(),
        )
      ).status,
      403,
    );
    assert.equal(
      (await call(null, "GET", `/societies/${A}/roadmap/sprints`)).status,
      401,
    );
    for (const body of [
      sprint({ name: { set: "x" } }),
      sprint({ status: { set: "active" } }),
      sprint({ status: "nope" }),
      sprint({ startDate: "garbage" }),
      sprint({ endDate: "2029-12-01" }),
      { name: "no dates" },
    ]) {
      const res = await call(
        "chairA",
        "POST",
        `/societies/${A}/roadmap/sprints`,
        body,
      );
      assert.equal(res.status, 400, JSON.stringify(body));
    }
    assert.equal(
      (
        await call(
          "chairA",
          "PUT",
          `/societies/${A}/roadmap/sprints/${MISSING}`,
          {},
        )
      ).status,
      404,
    );
    const theirs = await call(
      "admin",
      "POST",
      `/societies/${B}/roadmap/sprints`,
      sprint({ name: `sprint-${RUN}-b` }),
    );
    assert.equal(theirs.status, 201);
    assert.equal(
      (
        await call(
          "chairA",
          "PUT",
          `/societies/${A}/roadmap/sprints/${theirs.body.data.id}`,
          { goal: "x" },
        )
      ).status,
      403,
    );
  });

  test("milestones: create, list by due date, and the same scope and input rules", async () => {
    const mk = (over = {}) => ({
      title: `milestone-${RUN}`,
      description: "d",
      dueDate: "2030-06-01",
      ...over,
    });
    const late = await call(
      "chairA",
      "POST",
      `/societies/${A}/roadmap/milestones`,
      mk({ dueDate: "2030-09-01" }),
    );
    const early = await call(
      "chairA",
      "POST",
      `/societies/${A}/roadmap/milestones`,
      mk({ title: `milestone-${RUN}-early` }),
    );
    assert.equal(late.status, 201, late.text.slice(0, 200));
    assert.equal(late.body.data.status, "pending");
    const list = await call(
      "chairA",
      "GET",
      `/societies/${A}/roadmap/milestones`,
    );
    const ids = list.body.data.map((m) => m.id);
    const earlyAt = ids.indexOf(early.body.data.id);
    const lateAt = ids.indexOf(late.body.data.id);
    assert.ok(earlyAt >= 0 && lateAt >= 0, "both milestones are listed");
    assert.ok(earlyAt < lateAt);
    assert.equal(
      (await call("chairA", "GET", `/societies/${B}/roadmap/milestones`))
        .status,
      403,
    );
    assert.equal(
      (
        await call(
          "chairA",
          "POST",
          `/societies/${A}/roadmap/milestones`,
          mk({ status: { set: "achieved" } }),
        )
      ).status,
      400,
    );
    assert.equal(
      (
        await call("chairA", "POST", `/societies/${A}/roadmap/milestones`, {
          title: "no date",
        })
      ).status,
      400,
    );
  });
});

describe("roadmap: edit and delete", () => {
  test("milestones can be edited and both kinds deleted, only within the caller's society", async () => {
    const make = async (key, society, kind, body) => {
      const res = await call(
        key,
        "POST",
        `/societies/${society}/roadmap/${kind}`,
        body,
      );
      assert.equal(res.status, 201, res.text.slice(0, 200));
      return res.body.data.id;
    };
    const milestone = { title: `milestone-${RUN}-del`, dueDate: "2030-01-01" };
    const sprint = {
      name: `sprint-${RUN}-del`,
      startDate: "2030-01-01",
      endDate: "2030-01-14",
    };
    for (const [kind, body] of [
      ["milestones", milestone],
      ["sprints", sprint],
    ]) {
      const theirs = await make("admin", B, kind, body);
      // naming your own society in the URL does not reach another society's row
      assert.equal(
        (
          await call(
            "chairA",
            "DELETE",
            `/societies/${A}/roadmap/${kind}/${theirs}`,
          )
        ).status,
        403,
      );
      const mine = await make("chairA", A, kind, body);
      const url = `/societies/${A}/roadmap/${kind}/${mine}`;
      assert.equal((await call("admin", "DELETE", url)).status, 200);
      assert.equal((await call("admin", "DELETE", url)).status, 404);
    }

    const id = await make("chairA", A, "milestones", milestone);
    const url = `/societies/${A}/roadmap/milestones/${id}`;
    const edited = await call("chairA", "PUT", url, {
      status: "achieved",
      societyId: B,
    });
    assert.equal(edited.status, 200, edited.text.slice(0, 200));
    assert.equal(edited.body.data.status, "achieved");
    assert.equal(edited.body.data.societyId, A);
    assert.equal(
      (await call("chairA", "PUT", url, { status: { set: "pending" } })).status,
      400,
    );
  });
});
