"use strict";

/**
 * Audit follow-up F4 over HTTP.
 *
 *  F3 - creating a transaction writes an audit entry; a transaction's
 *       description can be cleared with an empty string.
 *  F4 - PATCH /announcements/:id keeps societyId consistent with the audience:
 *       leaving SOCIETY clears the society, a lone societyId on a non-SOCIETY
 *       announcement does not attach one, and SOCIETY without a society is 400.
 *
 * Needs a running harness: TEST_BASE_URL + TEST_READY_FILE (helpers/target.js).
 */

const { test, describe } = require("node:test");
const assert = require("node:assert/strict");

const { requireHarnessTarget, withDatabase } = require("./helpers/target");
const { createSession } = require("./helpers/session");

const target = requireHarnessTarget();
const session = createSession(target);
const { societies } = target.ready.fixtures;
const A = societies.A.id;
const RUN = Date.now();

describe("F4: announcement PATCH society handling", () => {
  const create = async (body) => {
    const res = await session.request("admin", "POST", "/announcements", {
      body: { title: `f4-${RUN}`, message: "m", ...body },
    });
    assert.equal(res.status, 201, res.text.slice(0, 200));
    return res.body.data.id || res.body.data._id;
  };
  const stored = (id) =>
    withDatabase(target, (db, ObjectId) =>
      db.collection("announcements").findOne({ _id: new ObjectId(id) }),
    );

  test("leaving SOCIETY clears the society", async () => {
    const id = await create({ targetAudience: "SOCIETY", societyId: A });
    const res = await session.request(
      "admin",
      "PATCH",
      `/announcements/${id}`,
      {
        body: { targetAudience: "ALL" },
      },
    );
    assert.equal(res.status, 200, res.text.slice(0, 200));
    assert.equal((await stored(id)).societyId ?? null, null);
  });

  test("a lone societyId on a non-SOCIETY announcement attaches nothing", async () => {
    const id = await create({ targetAudience: "ALL" });
    const res = await session.request(
      "admin",
      "PATCH",
      `/announcements/${id}`,
      {
        body: { societyId: A },
      },
    );
    assert.equal(res.status, 200, res.text.slice(0, 200));
    assert.equal((await stored(id)).societyId ?? null, null);
  });

  test("SOCIETY without a society is 400 and nothing changes", async () => {
    const id = await create({ targetAudience: "ALL" });
    const res = await session.request(
      "admin",
      "PATCH",
      `/announcements/${id}`,
      {
        body: { targetAudience: "SOCIETY" },
      },
    );
    assert.equal(res.status, 400, res.text.slice(0, 200));
    assert.equal((await stored(id)).targetAudience, "ALL");
  });

  test("SOCIETY with a society keeps it", async () => {
    const id = await create({ targetAudience: "ALL" });
    const res = await session.request(
      "admin",
      "PATCH",
      `/announcements/${id}`,
      {
        body: { targetAudience: "SOCIETY", societyId: A },
      },
    );
    assert.equal(res.status, 200, res.text.slice(0, 200));
    assert.equal(String((await stored(id)).societyId), A);
  });
});
