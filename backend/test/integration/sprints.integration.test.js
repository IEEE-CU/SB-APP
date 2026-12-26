"use strict";

/**
 * Sprints and milestones over HTTP on Postgres.
 *
 * What is pinned:
 *   - society scope: a caller outside the society gets 403, never data;
 *   - input is type-checked (an object such as { set: "active" } is a 400, not a
 *     Prisma operator).
 *
 * Needs a running harness: TEST_BASE_URL + TEST_READY_FILE (helpers/target.js).
 */

const { test, describe, after } = require("node:test");
const assert = require("node:assert/strict");

const { requireHarnessTarget, withDatabase } = require("./helpers/target");
const { createSession } = require("./helpers/session");

const target = requireHarnessTarget();
const session = createSession(target);
const { societies } = target.ready.fixtures;
const A = societies.A.id;
const B = societies.B.id;
const RUN = Date.now();
const MISSING = "5f5f5f5f-5f5f-4f5f-8f5f-5f5f5f5f5f5f";

const call = (key, method, route, body) =>
  session.request(key, method, route, body === undefined ? {} : { body });

after(async () => {
  await withDatabase(target, async (prisma) => {
    await prisma.sprint.deleteMany({
      where: { name: { startsWith: `sprint-${RUN}` } },
    });
    await prisma.milestone.deleteMany({
      where: { title: { startsWith: `milestone-${RUN}` } },
    });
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
