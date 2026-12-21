"use strict";

/**
 * pg_dump backup -> pg_restore round trip against disposable databases.
 *
 * Needs pg_dump/pg_restore (see src/utils/pgTools.js: PG_DUMP_BIN/PG_RESTORE_BIN,
 * PG_DOCKER_CONTAINER, or PATH). Without one the tests FAIL, never skip.
 * Own databases, own child processes: nothing touches the harness database.
 */

const { test, describe, before, after } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawnSync } = require("child_process");
const { Client } = require("pg");

const {
  createTestDatabase,
  dropTestDatabase,
} = require("../../scripts/lib/test-db");

const BACKEND = path.resolve(__dirname, "..", "..");

const script = (db, body, backupDir) =>
  spawnSync(process.execPath, ["-e", body], {
    cwd: BACKEND,
    encoding: "utf8",
    env: {
      PATH: process.env.PATH,
      SystemRoot: process.env.SystemRoot,
      TEMP: process.env.TEMP,
      TMP: process.env.TMP,
      HOME: process.env.HOME,
      NODE_ENV: "test",
      DATABASE_URL: db.url,
      ALLOW_DESTRUCTIVE_DB_OPS: db.name,
      PG_DUMP_BIN: process.env.PG_DUMP_BIN,
      PG_RESTORE_BIN: process.env.PG_RESTORE_BIN,
      PG_DOCKER_CONTAINER: process.env.PG_DOCKER_CONTAINER,
      BACKUP_DIR_FOR_TEST: backupDir,
    },
  });

const BACKUP = `
const { registerEphemeralTarget } = require("./src/utils/dbSafety");
registerEphemeralTarget(process.env.DATABASE_URL);
require("./src/scripts/backup").performBackup({ backupDir: process.env.BACKUP_DIR_FOR_TEST })
  .then((r) => { console.log(JSON.stringify({ file: r })); process.exit(0); },
        (e) => { console.error(e.code + ": " + e.message); process.exit(1); });
`;
const restoreScript = (file) => `
const { registerEphemeralTarget } = require("./src/utils/dbSafety");
registerEphemeralTarget(process.env.DATABASE_URL);
require("./src/scripts/restore").performRestore({ file: ${JSON.stringify(file)}, backupDir: process.env.BACKUP_DIR_FOR_TEST })
  .then(() => process.exit(0), (e) => { console.error(e.code + ": " + e.message); process.exit(1); });
`;

const withClient = async (db, fn) => {
  const c = new Client({ connectionString: db.url });
  await c.connect();
  try {
    return await fn(c);
  } finally {
    await c.end();
  }
};

describe("backup and restore", () => {
  let a, b, dir;
  before(async () => {
    a = await createTestDatabase();
    b = await createTestDatabase();
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "sbapp-bk-it-"));
  });
  after(async () => {
    if (a) await dropTestDatabase(a.name);
    if (b) await dropTestDatabase(b.name);
    if (dir) fs.rmSync(dir, { recursive: true, force: true });
  });

  const insert = (c, email) =>
    c.query(
      `INSERT INTO users (id, email, password, name, "updatedAt")
       VALUES (gen_random_uuid(), $1, 'hash', 'N', now()) RETURNING id`,
      [email],
    );

  test("round trip restores the exact data and removes later changes", async () => {
    let userId;
    await withClient(a, async (c) => {
      userId = (await insert(c, "keep@example.test")).rows[0].id;
      await c.query(
        `INSERT INTO audit_logs (id, "userId", action, module, details)
         VALUES (gen_random_uuid(), $1, 'bk_probe', 'test', '{"k":1}')`,
        [userId],
      );
    });

    const made = script(a, BACKUP, dir);
    assert.equal(made.status, 0, made.stdout + made.stderr);
    const file = JSON.parse(made.stdout.trim().split("\n").pop()).file;
    assert.ok(fs.existsSync(file));
    assert.deepEqual(
      fs.readdirSync(dir).filter((n) => n.endsWith(".partial")),
      [],
    );

    await withClient(a, async (c) => {
      await insert(c, "later@example.test");
      await c.query(`DELETE FROM audit_logs`);
      await c.query(`DELETE FROM users WHERE id = $1`, [userId]);
    });

    const restored = script(a, restoreScript(file), dir);
    assert.equal(restored.status, 0, restored.stdout + restored.stderr);

    await withClient(a, async (c) => {
      const users = await c.query(`SELECT email FROM users ORDER BY email`);
      assert.deepEqual(
        users.rows.map((r) => r.email),
        ["keep@example.test"],
      );
      const audit = await c.query(
        `SELECT "userId", details FROM audit_logs WHERE action='bk_probe'`,
      );
      assert.equal(audit.rowCount, 1);
      assert.equal(audit.rows[0].userId, userId);
      assert.equal(audit.rows[0].details.k, 1);
    });
  });

  test("a second backup with the same timestamp is refused and never overwrites", async () => {
    const sameDir = fs.mkdtempSync(path.join(os.tmpdir(), "sbapp-bk-same-"));
    try {
      // Freeze the clock so both backups pick the same final file name.
      const FROZEN = `Date.prototype.toISOString = () => "2030-01-01T00:00:00.000Z";\n${BACKUP}`;
      const first = script(a, FROZEN, sameDir);
      assert.equal(first.status, 0, first.stdout + first.stderr);
      const file = JSON.parse(first.stdout.trim().split("\n").pop()).file;
      const original = fs.readFileSync(file);

      // Change the database so a replacement would differ from the original.
      await withClient(a, (c) => insert(c, "same-stamp@example.test"));

      const again = script(a, FROZEN, sameDir);
      assert.notEqual(again.status, 0);
      assert.match(again.stderr, /BACKUP_EXISTS/);
      assert.ok(fs.readFileSync(file).equals(original));
      assert.deepEqual(fs.readdirSync(sameDir), [path.basename(file)]);
    } finally {
      fs.rmSync(sameDir, { recursive: true, force: true });
    }
  });

  test("a backup of one database is refused for another, and nothing changes", async () => {
    const file = path.join(
      dir,
      fs.readdirSync(dir).find((n) => n.endsWith(".dump")),
    );
    await withClient(b, (c) => insert(c, "b-only@example.test"));
    const res = script(b, restoreScript(file), dir);
    assert.notEqual(res.status, 0);
    assert.match(res.stderr, /CROSS_DATABASE_RESTORE/);
    await withClient(b, async (c) => {
      const r = await c.query(`SELECT email FROM users`);
      assert.deepEqual(
        r.rows.map((x) => x.email),
        ["b-only@example.test"],
      );
    });
  });

  test("a corrupt or non-archive file is refused before any write", async () => {
    const bad = path.join(dir, "backup-corrupt.dump");
    fs.writeFileSync(bad, "this is not a pg_dump archive");
    const res = script(b, restoreScript(bad), dir);
    assert.notEqual(res.status, 0);
    assert.match(res.stderr, /INVALID_BACKUP|RESTORE_FAILED/);
    await withClient(b, async (c) => {
      const r = await c.query(`SELECT count(*)::int AS n FROM users`);
      assert.equal(r.rows[0].n, 1);
    });
  });
});
