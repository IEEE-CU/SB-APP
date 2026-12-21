"use strict";

/**
 * Office-bearer and member CRUD for a society, written against the route before it was
 * split into route and service, so it pins the behaviour the split must keep: status codes,
 * messages, ordering, duplicate handling, bulk replace atomicity, and the list/budget
 * endpoints that share the same update helper.
 */

const { test, describe, after } = require("node:test");
const assert = require("node:assert/strict");

const { requireHarnessTarget, withDatabase } = require("./helpers/target");
const { createSession } = require("./helpers/session");

const target = requireHarnessTarget();
const { request } = createSession(target);
const MISSING = "5f5f5f5f-5f5f-4f5f-8f5f-5f5f5f5f5f5f";
const RUN = Date.now();

let societyId;
const created = [];

after(async () => {
  await withDatabase(target, (prisma) =>
    prisma.society.deleteMany({ where: { id: { in: created } } }),
  );
});

const admin = (method, route, body) =>
  request("admin", method, route, body === undefined ? {} : { body });

describe("society roster CRUD", () => {
  test("setup: a society to work on", async () => {
    const res = await admin("POST", "/societies", {
      name: `Roster Society ${RUN}`,
    });
    assert.equal(res.status, 201, res.text.slice(0, 200));
    societyId = res.body.data.id;
    created.push(societyId);
  });

  test("office bearers: add (201 + full list), sortOrder follows insertion, defaults applied", async () => {
    const a = await admin("POST", `/societies/${societyId}/office-bearers`, {
      name: "Ada",
      position: "Chair",
      email: "ada@example.test",
    });
    assert.equal(a.status, 201, a.text.slice(0, 200));
    assert.equal(a.body.data.length, 1);
    assert.equal(a.body.data[0].phone, "");
    assert.equal(a.body.data[0].termYear, new Date().getFullYear());

    const b = await admin("POST", `/societies/${societyId}/office-bearers`, {
      name: "Bob",
      position: "Treasurer",
      email: "bob@example.test",
      phone: "123",
    });
    assert.deepEqual(
      b.body.data.map((o) => o.name),
      ["Ada", "Bob"],
    );
  });

  test("office bearers: update whitelists fields; unknown ids and ids of other societies are 404", async () => {
    const list = await admin("GET", `/societies/${societyId}/office-bearers`);
    assert.equal(list.status, 200);
    const ob = list.body.data[0];

    const ok = await admin(
      "PUT",
      `/societies/${societyId}/office-bearers/${ob.id}`,
      { name: "Ada L.", id: MISSING },
    );
    assert.equal(ok.status, 200, ok.text.slice(0, 200));
    assert.equal(ok.body.data.name, "Ada L.");
    assert.equal(ok.body.data.id, ob.id);

    const missing = await admin(
      "PUT",
      `/societies/${societyId}/office-bearers/${MISSING}`,
      { name: "x" },
    );
    assert.equal(missing.status, 404);
    assert.equal(missing.body.message, "Office bearer not found");

    const bad = await admin(
      "PUT",
      `/societies/${societyId}/office-bearers/not-an-id`,
      { name: "x" },
    );
    assert.equal(bad.status, 404);
  });

  test("office bearers: bulk replace validates the list and replaces atomically", async () => {
    const notList = await admin(
      "PUT",
      `/societies/${societyId}/office-bearers`,
      { officeBearers: "nope" },
    );
    assert.equal(notList.status, 400);
    assert.equal(notList.body.message, "officeBearers must be a list");

    const ok = await admin("PUT", `/societies/${societyId}/office-bearers`, {
      officeBearers: [
        { name: "One", position: "P1", email: "1@example.test" },
        { name: "Two", position: "P2", email: "2@example.test" },
      ],
    });
    assert.equal(ok.status, 200, ok.text.slice(0, 200));
    assert.deepEqual(
      ok.body.data.map((o) => o.name),
      ["One", "Two"],
    );

    // A bad row (missing required name) must leave the previous list intact.
    const bad = await admin("PUT", `/societies/${societyId}/office-bearers`, {
      officeBearers: [{ position: "no name" }],
    });
    assert.ok(bad.status >= 400, `expected an error, got ${bad.status}`);
    const after = await admin("GET", `/societies/${societyId}/office-bearers`);
    assert.deepEqual(
      after.body.data.map((o) => o.name),
      ["One", "Two"],
    );
  });

  test("office bearers: delete is idempotent and always answers 200", async () => {
    const list = await admin("GET", `/societies/${societyId}/office-bearers`);
    const id = list.body.data[0].id;
    const first = await admin(
      "DELETE",
      `/societies/${societyId}/office-bearers/${id}`,
    );
    assert.equal(first.status, 200);
    assert.equal(first.body.message, "Office bearer removed");
    const again = await admin(
      "DELETE",
      `/societies/${societyId}/office-bearers/${id}`,
    );
    assert.equal(again.status, 200);
    const left = await admin("GET", `/societies/${societyId}/office-bearers`);
    assert.equal(left.body.data.length, 1);
  });

  test("members: add, duplicate IEEE id is 400, list, delete", async () => {
    const m1 = await admin("POST", `/societies/${societyId}/members`, {
      ieeeId: `${RUN}1`,
      name: "Member One",
      grade: "Member",
      email: "m1@example.test",
    });
    assert.equal(m1.status, 201, m1.text.slice(0, 200));
    assert.equal(m1.body.data[0].contactNumber, "");

    const dup = await admin("POST", `/societies/${societyId}/members`, {
      ieeeId: `${RUN}1`,
      name: "Dup",
      grade: "Member",
      email: "d@example.test",
    });
    assert.equal(dup.status, 400);
    assert.equal(dup.body.message, "Member with this IEEE ID already exists");

    const list = await admin("GET", `/societies/${societyId}/members`);
    assert.equal(list.status, 200);
    assert.equal(list.body.data.length, 1);

    const del = await admin(
      "DELETE",
      `/societies/${societyId}/members/${list.body.data[0].id}`,
    );
    assert.equal(del.status, 200);
    assert.equal(del.body.message, "Member removed");
    const empty = await admin("GET", `/societies/${societyId}/members`);
    assert.equal(empty.body.data.length, 0);
  });

  test("members: bulk replace validates, rejects duplicate ids and keeps the old roster", async () => {
    const notList = await admin("PUT", `/societies/${societyId}/members`, {
      members: {},
    });
    assert.equal(notList.status, 400);
    assert.equal(notList.body.message, "members must be a list");

    const ok = await admin("PUT", `/societies/${societyId}/members`, {
      members: [
        {
          ieeeId: `${RUN}a`,
          name: "A",
          grade: "Member",
          email: "a@example.test",
        },
        {
          ieeeId: `${RUN}b`,
          name: "B",
          grade: "Member",
          email: "b@example.test",
        },
      ],
    });
    assert.equal(ok.status, 200, ok.text.slice(0, 200));
    assert.equal(ok.body.data.length, 2);

    const dup = await admin("PUT", `/societies/${societyId}/members`, {
      members: [
        {
          ieeeId: `${RUN}z`,
          name: "Z",
          grade: "Member",
          email: "z@example.test",
        },
        {
          ieeeId: `${RUN}z`,
          name: "Z2",
          grade: "Member",
          email: "z2@example.test",
        },
      ],
    });
    assert.equal(dup.status, 400);
    assert.equal(dup.body.message, "Member with this IEEE ID already exists");
    const kept = await admin("GET", `/societies/${societyId}/members`);
    assert.deepEqual(kept.body.data.map((m) => m.name).sort(), ["A", "B"]);
  });

  test("unknown or malformed society ids", async () => {
    const bad = await admin("GET", "/societies/not-an-id/office-bearers");
    assert.equal(bad.status, 400);
    assert.equal(bad.body.message, "Invalid ID format.");
    const missing = await admin("GET", `/societies/${MISSING}/members`);
    assert.equal(missing.status, 404);
    assert.equal(missing.body.message, "Society not found");
  });

  test("budget, logo and signature updates share one helper: 404 for a missing society", async () => {
    const budget = await admin("PATCH", `/societies/${societyId}/budget`, {
      budget: 1500.5,
    });
    assert.equal(budget.status, 200, budget.text.slice(0, 200));
    assert.equal(budget.body.data.budget, 1500.5);

    const invalid = await admin("PATCH", `/societies/${societyId}/budget`, {
      budget: "abc",
    });
    assert.equal(invalid.status, 400);
    assert.equal(invalid.body.message, "Valid budget amount required");

    const logo = await admin("PATCH", `/societies/${societyId}/logo`, {
      logoUrl: "https://example.test/logo.png",
    });
    assert.equal(logo.status, 200);
    assert.equal(logo.body.data.logoUrl, "https://example.test/logo.png");

    const sig = await admin("PATCH", `/societies/${societyId}/signature`, {
      advisorSignatureUrl: "https://example.test/sig.png",
    });
    assert.equal(sig.status, 200);

    const gone = await admin("PATCH", `/societies/${MISSING}/budget`, {
      budget: 1,
    });
    assert.equal(gone.status, 404);
    const badId = await admin("PATCH", "/societies/nope/budget", { budget: 1 });
    assert.equal(badId.status, 400);
  });
});
