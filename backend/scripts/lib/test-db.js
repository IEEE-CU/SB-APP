"use strict";

/**
 * Disposable PostgreSQL databases for tests.
 *
 * One TEMPLATE database ("sbapp_it_template") has every migration applied. Each
 * test run clones it (CREATE DATABASE ... TEMPLATE, tens of milliseconds) into
 * a uniquely named database and drops it afterwards, so tests never share state
 * and never touch a persistent database.
 *
 * The template is rebuilt automatically when any file under prisma/migrations
 * changes (its checksum is stored as the database comment).
 *
 * Safety: the admin connection must be a loopback address, and only databases
 * this module created (prefix "sbapp_it_") are ever dropped.
 *
 * Admin URL: TEST_DATABASE_ADMIN_URL, default the docker-compose dev server
 * (postgresql://sbapp:sbapp_dev_only@127.0.0.1:5432/postgres). The role needs
 * CREATEDB, which the compose "sbapp" role has as the database owner/superuser.
 */

const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const { spawnSync } = require("child_process");
const { Client } = require("pg");

const BACKEND_ROOT = path.resolve(__dirname, "..", "..");
const MIGRATIONS_DIR = path.join(BACKEND_ROOT, "prisma", "migrations");
const TEMPLATE = "sbapp_it_template";
const PREFIX = "sbapp_it_";
const LOOPBACK = new Set(["127.0.0.1", "localhost", "::1", "[::1]"]);
const DEFAULT_ADMIN_URL =
  "postgresql://sbapp:sbapp_dev_only@127.0.0.1:5432/postgres";

function adminUrl() {
  const raw = process.env.TEST_DATABASE_ADMIN_URL || DEFAULT_ADMIN_URL;
  let url;
  try {
    url = new URL(raw);
  } catch {
    throw new Error("TEST_DATABASE_ADMIN_URL is not a valid URL");
  }
  if (!/^postgres(ql)?:$/.test(url.protocol)) {
    throw new Error("TEST_DATABASE_ADMIN_URL must be a postgresql:// URL");
  }
  if (
    !LOOPBACK.has(url.hostname) ||
    url.searchParams.has("host") ||
    url.searchParams.has("hostaddr")
  ) {
    throw new Error(
      "Refusing to create test databases on a non-loopback server",
    );
  }
  return url;
}

const urlFor = (admin, dbName) => {
  const u = new URL(admin.href);
  u.pathname = `/${dbName}`;
  return u.href;
};

async function withAdmin(fn) {
  const admin = adminUrl();
  const client = new Client({ connectionString: urlFor(admin, "postgres") });
  await client.connect();
  try {
    return await fn(client, admin);
  } finally {
    await client.end();
  }
}

const quote = (name) => `"${name.replace(/"/g, '""')}"`;

function migrationsChecksum() {
  const hash = crypto.createHash("sha256");
  const dirs = fs
    .readdirSync(MIGRATIONS_DIR, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name)
    .sort();
  for (const dir of dirs) {
    hash.update(dir);
    hash.update(
      fs.readFileSync(path.join(MIGRATIONS_DIR, dir, "migration.sql")),
    );
  }
  return hash.digest("hex");
}

function migrate(databaseUrl) {
  const cli = require.resolve("prisma/build/index.js", {
    paths: [BACKEND_ROOT],
  });
  const result = spawnSync(process.execPath, [cli, "migrate", "deploy"], {
    cwd: BACKEND_ROOT,
    env: { ...process.env, DATABASE_URL: databaseUrl },
    encoding: "utf8",
  });
  if (result.status !== 0) {
    throw new Error(
      `prisma migrate deploy failed:\n${result.stdout}\n${result.stderr}`,
    );
  }
}

/**
 * Prisma 7 has no postinstall hook, so a fresh clone has no generated client and
 * the seed or tests fail on require. Generate it once when it is missing.
 */
function ensurePrismaClient() {
  try {
    require.resolve(".prisma/client/default", {
      paths: [require.resolve("@prisma/client", { paths: [BACKEND_ROOT] })],
    });
    return;
  } catch {
    /* not generated yet */
  }
  const cli = require.resolve("prisma/build/index.js", {
    paths: [BACKEND_ROOT],
  });
  const result = spawnSync(
    process.execPath,
    [
      cli,
      "generate",
      "--schema",
      path.join(BACKEND_ROOT, "prisma", "schema.prisma"),
    ],
    { cwd: BACKEND_ROOT, encoding: "utf8" },
  );
  if (result.status !== 0) {
    throw new Error(
      `prisma generate failed:\n${result.stdout}\n${result.stderr}`,
    );
  }
}

/** Builds (or rebuilds) the migrated template database when it is missing or stale. */
async function ensureTemplate() {
  await withAdmin(async (client, admin) => {
    // One builder at a time, even across processes.
    await client.query("SELECT pg_advisory_lock(727274)");
    try {
      await ensureTemplateLocked(client, admin);
    } finally {
      await client.query("SELECT pg_advisory_unlock(727274)");
    }
  });
}

/** Body of ensureTemplate; the caller must hold the advisory lock on this client. */
async function ensureTemplateLocked(client, admin) {
  const wanted = migrationsChecksum();
  const existing = await client.query(
    `SELECT shobj_description(oid, 'pg_database') AS comment
       FROM pg_database WHERE datname = $1`,
    [TEMPLATE],
  );
  if (existing.rowCount && existing.rows[0].comment === wanted) return;

  if (existing.rowCount) {
    await client.query(`DROP DATABASE ${quote(TEMPLATE)} WITH (FORCE)`);
  }
  await client.query(`CREATE DATABASE ${quote(TEMPLATE)}`);
  migrate(urlFor(admin, TEMPLATE));
  await client.query(`COMMENT ON DATABASE ${quote(TEMPLATE)} IS '${wanted}'`);
}

/** Creates a fresh database cloned from the template. Returns { name, url }. */
async function createTestDatabase({ onName } = {}) {
  ensurePrismaClient();
  const name = `${PREFIX}${crypto.randomBytes(6).toString("hex")}`;
  // Report the name before CREATE DATABASE runs, so a caller interrupted
  // mid-creation still knows which database to drop.
  if (typeof onName === "function") onName(name);
  return withAdmin(async (client, admin) => {
    // Hold the template lock from the checksum check through the clone, so a
    // worktree with different migrations cannot rebuild it in between.
    await client.query("SELECT pg_advisory_lock(727274)");
    try {
      await ensureTemplateLocked(client, admin);
      await client.query(
        `CREATE DATABASE ${quote(name)} TEMPLATE ${quote(TEMPLATE)}`,
      );
    } finally {
      await client.query("SELECT pg_advisory_unlock(727274)");
    }
    return { name, url: urlFor(admin, name) };
  });
}

/** Drops a database created by createTestDatabase (and nothing else). */
async function dropTestDatabase(name) {
  if (
    typeof name !== "string" ||
    !name.startsWith(PREFIX) ||
    name === TEMPLATE
  ) {
    throw new Error("Refusing to drop a database this module did not create");
  }
  await withAdmin((client) =>
    client.query(`DROP DATABASE IF EXISTS ${quote(name)} WITH (FORCE)`),
  );
}

module.exports = {
  TEMPLATE,
  PREFIX,
  createTestDatabase,
  dropTestDatabase,
  ensureTemplate,
  adminUrl,
};
