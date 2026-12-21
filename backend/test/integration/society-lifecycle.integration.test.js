"use strict";

/**
 * Society lifecycle over real HTTP and a real database: creation (defaults, short-name
 * allocation, validation), retire / restore (soft delete, never a row delete) and who may
 * see retired societies. Replaces the old mocked unit test that only checked which filter
 * object reached the query.
 */

const { test, describe, after } = require("node:test");
const assert = require("node:assert/strict");

const { requireHarnessTarget, withDatabase } = require("./helpers/target");
const { createSession } = require("./helpers/session");

const target = requireHarnessTarget();
const { request } = createSession(target);
const MISSING = "5f5f5f5f-5f5f-4f5f-8f5f-5f5f5f5f5f5f";
const RUN = Date.now();

const created = [];
const create = async (body, key = "admin") => {
  const res = await request(key, "POST", "/societies", { body });
  if (res.status === 201) created.push(res.body.data.id);
  return res;
};
const list = (key, query = "") =>
  request(key, "GET", `/societies${query ? `?${query}` : ""}`);
const ids = (res) => res.body.data.map((s) => s.id);

after(async () => {
  await withDatabase(target, (prisma) =>
    prisma.society.deleteMany({ where: { id: { in: created } } }),
  );
});

describe("creating a society", () => {
  test("an administrator creates one with the documented defaults", async () => {
    const res = await create({ name: `Lifecycle Alpha ${RUN}` });

    assert.equal(res.status, 201, res.text.slice(0, 200));
    const s = res.body.data;
    assert.equal(s.type, "SOCIETY");
    assert.equal(s.isActive, true);
    assert.equal(s.budget, 0);
    assert.equal(s.description, "");
    assert.deepEqual(s.officeBearers, []);
    assert.deepEqual(s.members, []);
    assert.match(s.id, /^[0-9a-f-]{36}$/);
  });

  test("short names are made unique: the same name twice gets two different short names", async () => {
    const name = `Lifecycle Twin ${RUN}`;
    const first = await create({ name });
    const second = await create({ name });

    assert.equal(first.status, 201);
    assert.equal(second.status, 201);
    assert.notEqual(first.body.data.shortName, second.body.data.shortName);
  });

  test("simultaneous creations with the same short name all succeed with distinct short names", async () => {
    const responses = await Promise.all(
      Array.from({ length: 6 }, () =>
        create({ name: `Race Co ${RUN}`, shortName: `RACE${RUN % 1000}` }),
      ),
    );

    assert.deepEqual(
      responses.map((r) => r.status),
      Array(6).fill(201),
    );
    const names = responses.map((r) => r.body.data.shortName);
    assert.equal(new Set(names).size, 6, names.join(","));
  });

  test("only administrators may create; nothing is created for anyone else", async () => {
    for (const key of ["chairA", "memberA", "loner"]) {
      const res = await create({ name: `Denied ${key} ${RUN}` }, key);
      assert.equal(res.status, 403, key);
    }
    const anon = await request(null, "POST", "/societies", {
      body: { name: "Anon" },
    });
    assert.equal(anon.status, 401);
  });

  test("invalid input is a 400: missing name, non-text name, bad type, negative or non-numeric budget", async () => {
    for (const body of [
      {},
      { name: "" },
      { name: 5 },
      { name: ["x"] },
      { name: "Bad Type", type: "NOT_A_TYPE" },
      { name: "Neg", budget: -1 },
      { name: "Text", budget: "lots" },
      { name: "Fractions", budget: 10.005 },
    ]) {
      const res = await create(body);
      assert.equal(res.status, 400, JSON.stringify(body));
      assert.equal(res.body.success, false);
    }
  });

  test("the budget is stored exactly (two decimals) and read back as a number", async () => {
    const res = await create({ name: `Budget ${RUN}`, budget: 1234.56 });

    assert.equal(res.status, 201, res.text.slice(0, 200));
    assert.equal(res.body.data.budget, 1234.56);
  });
});

describe("retiring and restoring", () => {
  let id;
  test("retire and restore are administrator-only and only toggle isActive", async () => {
    id = (await create({ name: `Retire Me ${RUN}` })).body.data.id;

    const denied = await request("chairA", "PATCH", `/societies/${id}/retire`);
    assert.equal(denied.status, 403);

    const retired = await request("admin", "PATCH", `/societies/${id}/retire`);
    assert.equal(retired.status, 200, retired.text.slice(0, 200));
    assert.equal(retired.body.data.isActive, false);
    assert.equal(
      retired.body.data.name,
      `Retire Me ${RUN}`,
      "nothing else changed",
    );

    const stillThere = await withDatabase(target, (prisma) =>
      prisma.society.findUnique({ where: { id } }),
    );
    assert.ok(stillThere, "a retired society must remain a row");

    const deniedRestore = await request(
      "chairA",
      "PATCH",
      `/societies/${id}/restore`,
    );
    assert.equal(deniedRestore.status, 403);

    const restored = await request(
      "admin",
      "PATCH",
      `/societies/${id}/restore`,
    );
    assert.equal(restored.status, 200);
    assert.equal(restored.body.data.isActive, true);
  });

  test("retiring an unknown society is 404 and a malformed id is 400", async () => {
    const unknown = await request(
      "admin",
      "PATCH",
      `/societies/${MISSING}/retire`,
    );
    const malformed = await request(
      "admin",
      "PATCH",
      "/societies/not-an-id/retire",
    );

    assert.equal(unknown.status, 404);
    assert.equal(malformed.status, 400);
  });
});

describe("who sees retired societies", () => {
  test("lists hide them by default; only an administrator can ask for them", async () => {
    const res = await create({ name: `Hidden ${RUN}` });
    const id = res.body.data.id;
    await request("admin", "PATCH", `/societies/${id}/retire`);

    assert.equal(ids(await list("admin")).includes(id), false);
    assert.equal(
      ids(await list("admin", "includeInactive=true")).includes(id),
      true,
    );
    assert.equal(
      ids(await list("chairA", "includeInactive=true")).includes(id),
      false,
      "a non-administrator's includeInactive flag is ignored",
    );
  });

  test("an administrator without the flag still sees only active societies", async () => {
    const all = (await list("admin")).body.data;

    assert.ok(all.every((s) => s.isActive === true));
  });
});
