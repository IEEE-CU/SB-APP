"use strict";

/**
 * clearData and seed wipe users, but audit_logs must survive (its FK is ON DELETE SET NULL:
 * "the log outlives the user"). A plain TRUNCATE ... CASCADE would erase it.
 *
 * Own disposable database, own child process: nothing here touches the harness database.
 */

const { test, describe, before, after } = require("node:test");
const assert = require("node:assert/strict");
const path = require("path");
const { spawn, spawnSync } = require("child_process");
const { Client } = require("pg");

const {
  createTestDatabase,
  dropTestDatabase,
} = require("../../scripts/lib/test-db");

const BACKEND = path.resolve(__dirname, "..", "..");

const run = (db, script, extraEnv = {}) =>
  spawnSync(process.execPath, ["-e", script], {
    cwd: BACKEND,
    encoding: "utf8",
    env: {
      PATH: process.env.PATH,
      SystemRoot: process.env.SystemRoot,
      NODE_ENV: "test",
      DATABASE_URL: db.url,
      ALLOW_DESTRUCTIVE_DB_OPS: db.name,
      ...extraEnv,
    },
  });

describe("destructive scripts keep the audit log", () => {
  let db;
  before(async () => {
    db = await createTestDatabase();
  });
  after(async () => {
    if (db) await dropTestDatabase(db.name);
  });

  test("clearAllData removes users but keeps their audit rows, detached", async () => {
    const client = new Client({ connectionString: db.url });
    await client.connect();
    try {
      const { rows } = await client.query(
        `INSERT INTO users (id, email, password, name, "updatedAt")
         VALUES (gen_random_uuid(), 'wipe@example.test', 'x', 'Wipe', now()) RETURNING id`,
      );
      const userId = rows[0].id;
      await client.query(
        `INSERT INTO audit_logs (id, "userId", action, module, details)
         VALUES (gen_random_uuid(), $1, 'it_wipe_probe', 'test', '{"k":1}')`,
        [userId],
      );

      const result = run(
        db,
        `require("./src/scripts/clearData").clearAllData().then(()=>process.exit(0),e=>{console.error(e.message);process.exit(1)})`,
      );
      assert.equal(result.status, 0, result.stdout + result.stderr);

      const users = await client.query(`SELECT count(*)::int AS n FROM users`);
      assert.equal(users.rows[0].n, 0);
      const audit = await client.query(
        `SELECT "userId", details FROM audit_logs WHERE action = 'it_wipe_probe'`,
      );
      assert.equal(audit.rowCount, 1, "the audit row must survive the wipe");
      assert.equal(audit.rows[0].userId, null);
      assert.equal(audit.rows[0].details.k, 1);
      assert.equal(audit.rows[0].details.erasedUserId, userId);
    } finally {
      await client.end();
    }
  });

  test("an audit row committed while the wipe waits for its lock is kept", async () => {
    const writer = new Client({ connectionString: db.url });
    const probe = new Client({ connectionString: db.url });
    await writer.connect();
    await probe.connect();
    let child;
    try {
      // An open transaction holds a write lock on audit_logs, as an in-flight request would.
      await writer.query("BEGIN");
      await writer.query(
        `INSERT INTO audit_logs (id, action, module, details)
         VALUES (gen_random_uuid(), 'it_race_probe', 'test', '{"k":2}')`,
      );
      child = spawn(
        process.execPath,
        [
          "-e",
          `require("./src/scripts/clearData").clearAllData().then(()=>process.exit(0),e=>{console.error(e.message);process.exit(1)})`,
        ],
        {
          cwd: BACKEND,
          env: {
            PATH: process.env.PATH,
            SystemRoot: process.env.SystemRoot,
            NODE_ENV: "test",
            DATABASE_URL: db.url,
            ALLOW_DESTRUCTIVE_DB_OPS: db.name,
          },
          stdio: ["ignore", "pipe", "pipe"],
        },
      );
      let output = "";
      child.stdout.on("data", (d) => (output += d));
      child.stderr.on("data", (d) => (output += d));
      const exited = new Promise((resolve) =>
        child.on("exit", (code) => resolve(code)),
      );

      // Wait until the wipe is queued behind the writer's lock.
      let waiting = false;
      for (let i = 0; i < 100 && !waiting; i += 1) {
        const { rowCount } = await probe.query(
          `SELECT 1 FROM pg_locks WHERE NOT granted AND relation = 'audit_logs'::regclass`,
        );
        waiting = rowCount > 0;
        if (!waiting) await new Promise((r) => setTimeout(r, 100));
      }
      assert.ok(waiting, "the wipe never queued for the audit_logs lock");

      await writer.query("COMMIT");
      assert.equal(await exited, 0, output);

      const kept = await probe.query(
        `SELECT details FROM audit_logs WHERE action = 'it_race_probe'`,
      );
      assert.equal(
        kept.rowCount,
        1,
        "a row committed during the wipe was lost",
      );
    } finally {
      if (child && child.exitCode === null) child.kill();
      await writer.end().catch(() => {});
      await probe.end();
    }
  });

  test("seed refuses an explicit env that names another database URL", () => {
    const result = run(
      db,
      `require("./src/scripts/seed")({ env: { DATABASE_URL: "postgresql://x:y@127.0.0.1:5432/other", NODE_ENV: "test", ALLOW_DESTRUCTIVE_DB_OPS: "other" } }).then(()=>process.exit(0),e=>{console.error(e.message);process.exit(1)})`,
    );
    assert.equal(result.status, 1);
    assert.match(result.stderr, /must target the process DATABASE_URL/);
  });
});
