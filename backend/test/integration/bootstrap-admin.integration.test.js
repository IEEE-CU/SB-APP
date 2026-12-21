"use strict";

/**
 * Production admin bootstrap (src/scripts/bootstrapAdmin.js): runs as a child process against
 * its own disposable database with NODE_ENV=production, because that is where it is used and
 * where the destructive scripts refuse to run.
 */

const { test, describe, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const path = require("path");
const { spawn, spawnSync } = require("child_process");
const { Client } = require("pg");
const bcrypt = require("bcryptjs");

const {
  createTestDatabase,
  dropTestDatabase,
} = require("../../scripts/lib/test-db");

const BACKEND = path.resolve(__dirname, "..", "..");
const SCRIPT = path.join(BACKEND, "src", "scripts", "bootstrapAdmin.js");
const PASSWORD = "correct-horse-battery-staple-1";

function envFor(db, extra = {}) {
  return {
    PATH: process.env.PATH,
    SystemRoot: process.env.SystemRoot,
    NODE_ENV: "production",
    DATABASE_URL: db.url,
    BOOTSTRAP_ADMIN_EMAIL: "Counselor@Example.test",
    BOOTSTRAP_ADMIN_PASSWORD: PASSWORD,
    ...extra,
  };
}

const run = (db, extra) =>
  spawnSync(process.execPath, [SCRIPT], {
    cwd: BACKEND,
    encoding: "utf8",
    env: envFor(db, extra),
  });

const runAsync = (db, extra) =>
  new Promise((resolve) => {
    const child = spawn(process.execPath, [SCRIPT], {
      cwd: BACKEND,
      env: envFor(db, extra),
    });
    let out = "";
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", (d) => (out += d));
    child.on("close", (status) => resolve({ status, out }));
  });

describe("bootstrap:admin", () => {
  let db;
  let client;
  const q = async (sql, params) => (await client.query(sql, params)).rows;

  before(async () => {
    db = await createTestDatabase();
    client = new Client({ connectionString: db.url });
    await client.connect();
  });
  after(async () => {
    if (client) await client.end();
    if (db) await dropTestDatabase(db.name);
  });
  beforeEach(async () => {
    await client.query(
      "TRUNCATE users, roles, permissions, role_permissions, appointments, audit_logs RESTART IDENTITY CASCADE",
    );
  });

  test("creates RBAC data, one super_admin counselor and an audit row, in production mode", async () => {
    const r = run(db);
    assert.equal(r.status, 0, r.stderr + r.stdout);

    const users = await q("SELECT id, email, password, name FROM users");
    assert.equal(users.length, 1);
    assert.equal(users[0].email, "counselor@example.test");
    assert.ok(await bcrypt.compare(PASSWORD, users[0].password));

    const appts = await q(
      `SELECT r.name, r.level, a.status, a."approvedById" FROM appointments a JOIN roles r ON r.id = a."roleId"`,
    );
    assert.deepEqual(
      appts.map((a) => [a.name, a.level, a.status]),
      [["sb_branch_counselor", "super_admin", "approved"]],
    );

    const [{ roles }] = await q("SELECT count(*)::int AS roles FROM roles");
    const [{ perms }] = await q(
      "SELECT count(*)::int AS perms FROM permissions",
    );
    const [{ matrix }] = await q(
      "SELECT count(*)::int AS matrix FROM role_permissions",
    );
    assert.ok(roles > 5 && perms > 20 && matrix > 100);

    const audit = await q(
      "SELECT action, \"userId\" FROM audit_logs WHERE action = 'admin_bootstrap'",
    );
    assert.equal(audit.length, 1);
    assert.equal(audit[0].userId, users[0].id);
  });

  test("never prints the password", async () => {
    const r = run(db);
    assert.equal(r.status, 0);
    assert.ok(!(r.stdout + r.stderr).includes(PASSWORD));
  });

  test("refuses when any user already exists and changes nothing", async () => {
    await client.query(
      `INSERT INTO users (id, email, password, name, "updatedAt")
       VALUES (gen_random_uuid(), 'someone@example.test', 'x', 'Someone', now())`,
    );
    const r = run(db);
    assert.notEqual(r.status, 0);
    assert.match(r.stderr, /already has 1 user/);
    assert.equal((await q("SELECT 1 FROM roles")).length, 0);
    assert.equal((await q("SELECT 1 FROM appointments")).length, 0);
    assert.ok(!(r.stdout + r.stderr).includes(PASSWORD));
  });

  test("a second run is refused and leaves the first admin untouched", async () => {
    assert.equal(run(db).status, 0);
    const before = await q("SELECT id, password FROM users");
    const r = run(db, { BOOTSTRAP_ADMIN_EMAIL: "other@example.test" });
    assert.notEqual(r.status, 0);
    assert.deepEqual(await q("SELECT id, password FROM users"), before);
    assert.equal((await q("SELECT 1 FROM appointments")).length, 1);
  });

  test("waits for the advisory lock, so concurrent runs are serialized", async () => {
    const { ADVISORY_LOCK_KEY } = require("../../src/scripts/bootstrapAdmin");
    const holder = new Client({ connectionString: db.url });
    await holder.connect();
    try {
      await holder.query("SELECT pg_advisory_lock($1)", [ADVISORY_LOCK_KEY]);
      let finished = false;
      const pending = runAsync(db).then((r) => {
        finished = true;
        return r;
      });
      await new Promise((resolve) => setTimeout(resolve, 4000));
      assert.equal(
        finished,
        false,
        "ran while another bootstrap held the lock",
      );
      assert.equal((await q("SELECT 1 FROM users")).length, 0);
      await holder.query("SELECT pg_advisory_unlock($1)", [ADVISORY_LOCK_KEY]);
      const r = await pending;
      assert.equal(r.status, 0, r.out);
      assert.equal((await q("SELECT 1 FROM users")).length, 1);
    } finally {
      await holder.end();
    }
  });

  test("keeps existing roles/matrix edits and does not duplicate them", async () => {
    // Roles/permissions exist already (e.g. an earlier run died after the RBAC step, or an
    // operator edited the matrix): bootstrap must top up, never reset.
    assert.equal(run(db).status, 0);
    await client.query("TRUNCATE users, appointments CASCADE");
    const [{ id: editedId }] = await q(
      `UPDATE role_permissions SET "accessLevel" = 'none'
       WHERE id = (SELECT id FROM role_permissions WHERE "accessLevel" = 'full' LIMIT 1)
       RETURNING id`,
    );
    const before = await q("SELECT count(*)::int AS n FROM role_permissions");
    const r = run(db);
    assert.equal(r.status, 0, r.stderr);
    const after = await q("SELECT count(*)::int AS n FROM role_permissions");
    assert.equal(after[0].n, before[0].n);
    const [edited] = await q(
      `SELECT "accessLevel" FROM role_permissions WHERE id = $1`,
      [editedId],
    );
    assert.equal(edited.accessLevel, "none");
    assert.equal(
      (await q("SELECT 1 FROM roles WHERE name = 'sb_branch_counselor'"))
        .length,
      1,
    );
  });

  test("rejects bad input before touching the database", async () => {
    const cases = [
      [{ BOOTSTRAP_ADMIN_PASSWORD: "short" }, /at least 15/],
      [{ BOOTSTRAP_ADMIN_PASSWORD: "x".repeat(80) }, /at most 72/],
      [{ BOOTSTRAP_ADMIN_PASSWORD: "" }, /at least 15/],
      [{ BOOTSTRAP_ADMIN_EMAIL: "not-an-email" }, /valid email/],
      [{ BOOTSTRAP_ADMIN_EMAIL: "" }, /valid email/],
    ];
    for (const [extra, pattern] of cases) {
      const r = run(db, extra);
      assert.notEqual(r.status, 0, JSON.stringify(extra));
      assert.match(r.stderr, pattern);
    }
    assert.equal((await q("SELECT 1 FROM users")).length, 0);
    assert.equal((await q("SELECT 1 FROM roles")).length, 0);
  });

  test("fails cleanly without DATABASE_URL", async () => {
    const r = run(db, { DATABASE_URL: "" });
    assert.notEqual(r.status, 0);
  });
});
