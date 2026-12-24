"use strict";

/**
 * Society office bearers and members: what is accepted into the rosters.
 *
 * Needs a running harness: TEST_BASE_URL + TEST_READY_FILE (helpers/target.js).
 */

const { test } = require("node:test");
const assert = require("node:assert/strict");

const { requireHarnessTarget } = require("./helpers/target");
const { createSession } = require("./helpers/session");

const target = requireHarnessTarget();
const session = createSession(target);
const { societies } = target.ready.fixtures;
const base = `/societies/${societies.A.id}`;
const call = (method, path, body) =>
  session.request("admin", method, `${base}${path}`, { body });

test("an office bearer is added, edited and removed; bad values are a 400", async () => {
  const good = {
    name: " Roster Person ",
    position: "Chair",
    email: "roster@example.com",
    termYear: "2027",
  };
  for (const bad of [
    { ...good, name: { set: "x" } },
    { ...good, email: "" },
    { ...good, termYear: "soon" },
    { position: "Chair", email: "a@b.c" },
  ])
    assert.equal((await call("POST", "/office-bearers", bad)).status, 400);

  const added = await call("POST", "/office-bearers", good);
  assert.equal(added.status, 201, added.text.slice(0, 200));
  const row = added.body.data.find((o) => o.email === good.email);
  assert.equal(row.name, "Roster Person");
  assert.equal(row.termYear, 2027);

  const path = `/office-bearers/${row.id || row._id}`;
  assert.equal((await call("PUT", path, { name: ["x"] })).status, 400);
  const edited = await call("PUT", path, { position: "Secretary" });
  assert.equal(edited.body.data.position, "Secretary");
  assert.equal((await call("DELETE", path)).status, 200);
});

test("a member needs its details and an unused IEEE id", async () => {
  const good = {
    ieeeId: `R${Date.now()}`,
    name: "Member One",
    email: "m1@example.com",
    grade: "Student",
  };
  assert.equal(
    (await call("POST", "/members", { ...good, grade: 3 })).status,
    400,
  );
  const added = await call("POST", "/members", good);
  assert.equal(added.status, 201, added.text.slice(0, 200));
  assert.notEqual((await call("POST", "/members", good)).status, 201);
  const row = added.body.data.find((m) => m.ieeeId === good.ieeeId);
  assert.equal(
    (await call("DELETE", `/members/${row.id || row._id}`)).status,
    200,
  );
});
