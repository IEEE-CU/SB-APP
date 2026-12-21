// Backup and restore (pg_dump / pg_restore): everything that can be decided
// without a database. The real round trip is test/integration/backup-restore.
//
// PG_*_BIN point at a path that does not exist, so a test that wrongly reaches
// the point of running a tool fails with PG_TOOL/ENOENT instead of the
// refusal it expects.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const { performBackup } = require("../../src/scripts/backup");
const {
  performRestore,
  parseArchiveListing,
  assertBackupMatchesTarget,
  resolveBackupFile,
} = require("../../src/scripts/restore");
const { resolveTool, connectionFromUrl } = require("../../src/utils/pgTools");

const DB = "sbapp_unit_fixture";
const URL = `postgresql://svc_user:Sup3rS3cretPw@127.0.0.1:5432/${DB}`;
const NOWHERE = path.join(os.tmpdir(), "definitely-not-a-pg-tool");
const BASE_ENV = {
  DATABASE_URL: URL,
  PG_DUMP_BIN: NOWHERE,
  PG_RESTORE_BIN: NOWHERE,
};

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "sbapp-pgbk-"));

const LISTING = `;
; Archive created at 2026-12-21 09:48:02 UTC
;     dbname: ${DB}
;     Format: CUSTOM
;
4038; 0 27433 TABLE DATA public _prisma_migrations sbapp
4049; 0 27831 TABLE DATA public users sbapp
4050; 0 27832 TABLE DATA public roles sbapp
4076; 0 28088 TABLE DATA public audit_logs sbapp
4077; 0 28089 TABLE DATA other secret sbapp
`;

test("the archive listing yields the source database and public tables only", () => {
  const info = parseArchiveListing(LISTING);
  assert.equal(info.database, DB);
  assert.deepEqual(info.tableData, [
    "_prisma_migrations",
    "users",
    "roles",
    "audit_logs",
  ]);
});

test("a listing without a valid source database is refused", () => {
  for (const text of ["", "; nothing here", ";     dbname: bad name!\n"]) {
    assert.throws(
      () => parseArchiveListing(text),
      (err) => err.code === "INVALID_BACKUP",
    );
  }
});

test("a backup is only restorable into the database it came from", () => {
  assert.doesNotThrow(() => assertBackupMatchesTarget("db_a", "db_a"));
  for (const [source, target] of [
    ["db_a", "db_b"],
    ["db_a", "DB_A"],
    ["", "db_a"],
  ]) {
    assert.throws(
      () => assertBackupMatchesTarget(source, target),
      (err) => err.code === "CROSS_DATABASE_RESTORE",
    );
  }
});

test("restore refuses an unauthorized target before running any tool", async () => {
  await assert.rejects(
    () => performRestore({ env: BASE_ENV, file: "x.dump" }),
    (err) => err.code === "AUTHORIZATION_REQUIRED",
  );
  await assert.rejects(
    () =>
      performRestore({
        env: { ...BASE_ENV, ALLOW_DESTRUCTIVE_DB_OPS: "another_db" },
        file: "x.dump",
      }),
    (err) => err.code === "AUTHORIZATION_MISMATCH",
  );
  await assert.rejects(
    () =>
      performRestore({
        env: {
          ...BASE_ENV,
          ALLOW_DESTRUCTIVE_DB_OPS: DB,
          NODE_ENV: "production",
        },
        file: "x.dump",
      }),
    (err) => err.code === "PRODUCTION_ENVIRONMENT",
  );
});

test("restore refuses a hosted target and a missing target", async () => {
  await assert.rejects(
    () =>
      performRestore({
        env: {
          ...BASE_ENV,
          DATABASE_URL: `postgresql://u:p@db.abc.rds.amazonaws.com:5432/${DB}`,
          ALLOW_DESTRUCTIVE_DB_OPS: DB,
        },
        file: "x.dump",
      }),
    (err) => err.code === "PRODUCTION_TARGET",
  );
  await assert.rejects(
    () => performRestore({ env: {}, file: "x.dump" }),
    (err) => err.code === "MISSING_URI",
  );
});

test("backup needs an explicit target that names a database, and writes nothing otherwise", async () => {
  const dir = tmp();
  try {
    await assert.rejects(
      () => performBackup({ env: {}, backupDir: dir }),
      (err) => err.code === "MISSING_URI",
    );
    await assert.rejects(
      () =>
        performBackup({
          env: { ...BASE_ENV, DATABASE_URL: "postgresql://u:p@127.0.0.1:5432" },
          backupDir: dir,
        }),
      (err) => err.code === "NO_DATABASE_NAME",
    );
    assert.deepEqual(fs.readdirSync(dir), []);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("a backup whose tool cannot run leaves no file behind and never leaks the password", async () => {
  const dir = tmp();
  try {
    await assert.rejects(
      () => performBackup({ env: BASE_ENV, backupDir: dir }),
      (err) => {
        for (const leaked of ["Sup3rS3cretPw", "svc_user"]) {
          assert.equal(String(err.message).includes(leaked), false, leaked);
        }
        return true;
      },
    );
    assert.deepEqual(fs.readdirSync(dir), []);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("restore picks the newest .dump and ignores partial and foreign files", () => {
  const dir = tmp();
  try {
    const write = (name, mtime) => {
      const p = path.join(dir, name);
      fs.writeFileSync(p, "x");
      fs.utimesSync(p, mtime, mtime);
    };
    write("backup-a-old.dump", new Date("2026-01-01"));
    write("backup-a-new.dump", new Date("2026-06-01"));
    write("backup-a-newest.dump.partial", new Date("2026-12-01"));
    write("backup-old-mongo.json", new Date("2026-12-02"));
    assert.equal(
      path.basename(resolveBackupFile(undefined, dir)),
      "backup-a-new.dump",
    );
    assert.throws(() => resolveBackupFile(undefined, path.join(dir, "none")));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("tool resolution refuses unsafe configuration", () => {
  const conn = connectionFromUrl(URL);
  assert.throws(
    () => resolveTool("pg_dump", conn, { PG_DUMP_BIN: "pg_dump" }),
    (err) => err.code === "PG_TOOL_UNAVAILABLE",
  );
  assert.throws(
    () => resolveTool("pg_dump", conn, { PG_DOCKER_CONTAINER: "a b; rm -rf" }),
    (err) => err.code === "PG_TOOL_UNAVAILABLE",
  );
  assert.throws(
    () =>
      resolveTool(
        "pg_dump",
        connectionFromUrl("postgresql://u:p@db.example.com:5432/x"),
        { PG_DOCKER_CONTAINER: "sb-app-postgres" },
      ),
    (err) => err.code === "PG_TOOL_UNAVAILABLE",
  );
});

test("connection details are decoded from the URL without exposing them elsewhere", () => {
  const conn = connectionFromUrl(
    "postgresql://us%40er:p%2Fw@127.0.0.1:5433/mydb?sslmode=require",
  );
  assert.equal(conn.user, "us@er");
  assert.equal(conn.password, "p/w");
  assert.equal(conn.port, "5433");
  assert.equal(conn.dbName, "mydb");
  assert.equal(conn.sslmode, "require");
});
