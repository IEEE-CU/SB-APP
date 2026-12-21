"use strict";

/**
 * Validates and describes the integration target for a test process.
 *
 * Tests never start servers or databases. They are pointed at a harness that
 * was started by scripts/start-integration-server.js, via two explicit
 * variables, and refuse to run against anything else:
 *
 *   TEST_BASE_URL    exactly http://127.0.0.1:5057
 *   TEST_READY_FILE  the harness's unique ready-file (proves the harness is up
 *                    and names its disposable database)
 *
 * There is no default and no fallback to localhost:5000.
 */

const fs = require("fs");
const { Prisma } = require("@prisma/client");
const os = require("os");
const path = require("path");
const {
  HARNESS_HOST,
  HARNESS_PORT,
  HARNESS_DB_NAME_PATTERN,
} = require("./fixtures");

const EXPECTED_BASE_URL = `http://${HARNESS_HOST}:${HARNESS_PORT}`;

function refuse(message) {
  throw new Error(`Refusing to run integration tests: ${message}`);
}

function requireHarnessTarget() {
  const raw = process.env.TEST_BASE_URL;
  if (!raw) {
    refuse(`TEST_BASE_URL is not set (expected ${EXPECTED_BASE_URL}).`);
  }

  let url;
  try {
    url = new URL(raw);
  } catch {
    refuse("TEST_BASE_URL is not a valid URL.");
  }
  if (
    url.protocol !== "http:" ||
    url.hostname !== HARNESS_HOST ||
    url.port !== String(HARNESS_PORT) ||
    url.username ||
    url.password ||
    (url.pathname !== "/" && url.pathname !== "") ||
    url.search ||
    url.hash
  ) {
    refuse(`TEST_BASE_URL must be exactly ${EXPECTED_BASE_URL}.`);
  }

  const readyPath = process.env.TEST_READY_FILE;
  if (!readyPath) {
    refuse(
      "TEST_READY_FILE is not set (start the harness and pass its ready-file).",
    );
  }
  const resolved = path.resolve(readyPath);
  if (
    path.dirname(resolved).toLowerCase() !==
      path.resolve(os.tmpdir()).toLowerCase() ||
    !/^sb-app-integration-.+\.ready$/.test(path.basename(resolved))
  ) {
    refuse(
      "TEST_READY_FILE is not a harness ready-file in the OS temp directory.",
    );
  }
  let ready;
  try {
    ready = JSON.parse(fs.readFileSync(resolved, "utf8"));
  } catch {
    refuse("the harness ready-file cannot be read; is the harness running?");
  }
  if (
    ready.ready !== true ||
    ready.baseUrl !== EXPECTED_BASE_URL ||
    ready.host !== HARNESS_HOST ||
    ready.port !== HARNESS_PORT ||
    !ready.database ||
    ready.database.host !== HARNESS_HOST ||
    !HARNESS_DB_NAME_PATTERN.test(String(ready.database.name))
  ) {
    refuse("the ready-file does not describe the expected loopback harness.");
  }
  try {
    process.kill(ready.pid, 0);
  } catch {
    refuse("the harness process named in the ready-file is not running.");
  }

  const baseUrl = EXPECTED_BASE_URL;
  const api = (route, init = {}) => fetch(`${baseUrl}/api/v1${route}`, init);

  // Accounts can only be created by an administrator (POST /auth/register requires an
  // ADMIN token), so tests that need a disposable account create it as the fixture admin.
  const registerAccount = async (body) => {
    const { TEST_PASSWORD, USERS } = require("./fixtures");
    const login = await api("/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: USERS.admin.email,
        password: TEST_PASSWORD,
      }),
    });
    const { data } = await login.json();
    return api("/auth/register", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${data.token}`,
      },
      body: JSON.stringify(body),
    });
  };

  return { baseUrl, api, registerAccount, ready, database: ready.database };
}

/**
 * A Prisma client for the harness's disposable database (no write rules, no
 * safety nets: tests use it to seed odd states and to inspect what a request
 * left behind). Same guard everywhere: loopback host and a database named
 * sbapp_it_<hex> only.
 */
function connectHarnessDatabase(target) {
  const { host, name } = target.database;
  if (host !== HARNESS_HOST || !HARNESS_DB_NAME_PATTERN.test(String(name))) {
    refuse("database descriptor is not the harness's disposable database.");
  }
  const { PrismaClient } = require("@prisma/client");
  const { PrismaPg } = require("@prisma/adapter-pg");
  const { adminUrl } = require("../../../scripts/lib/test-db");
  const u = new URL(adminUrl().href);
  u.pathname = `/${name}`;
  return new PrismaClient({
    adapter: new PrismaPg({ connectionString: u.href, max: 2 }),
  });
}

/** Runs `fn(prisma)` against the disposable database and always disconnects. */
async function withDatabase(target, fn) {
  const prisma = connectHarnessDatabase(target);
  try {
    return await fn(prisma);
  } finally {
    await prisma.$disconnect();
  }
}

/**
 * Deletes ONE user created by a test from the harness's disposable database.
 * Only a user whose e-mail is in the integration test domain.
 */
async function deleteDisposableUser(target, userId, email) {
  if (!/@integration\.test$/.test(String(email))) {
    refuse("will only delete users in the @integration.test domain.");
  }
  return withDatabase(target, async (prisma) => {
    const result = await prisma.user.deleteMany({
      where: { id: String(userId), email },
    });
    return result.count;
  });
}

// Table name (as it was a collection name) -> Prisma model accessor.
const MODEL_OF = {
  societies: "society",
  societyterms: "societyTerm",
  users: "user",
  roles: "role",
  permissions: "permission",
  rolepermissions: "rolePermission",
  appointments: "appointment",
  auditlogs: "auditLog",
  files: "file",
  events: "event",
  eventregistrations: "eventRegistration",
  transactions: "transaction",
  announcements: "announcement",
  projectreports: "projectReport",
  projects: "project",
  calendarevents: "calendarEvent",
  channels: "channel",
  conversations: "conversation",
  messages: "message",
  notes: "note",
  tasks: "task",
  opportunities: "opportunity",
  reactions: "reaction",
  boardcards: "boardCard",
  notifications: "notification",
  milestones: "milestone",
  sprints: "sprint",
};

// Children that belong inside the row (they were embedded arrays before).
const INCLUDE_OF = {
  societies: {
    officeBearers: { orderBy: { sortOrder: "asc" } },
    members: { orderBy: { sortOrder: "asc" } },
  },
};

// Decimal columns come back as Decimal objects; tests compare plain numbers.
function plain(value) {
  if (value === null || value === undefined) return value;
  if (Prisma.Decimal.isDecimal(value)) return value.toNumber();
  if (value instanceof Date) return value;
  if (Array.isArray(value)) return value.map(plain);
  if (typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value).map(([k, v]) => [k, plain(v)]),
    );
  }
  return value;
}

/** One row by id with its child rows, money as numbers, or null. `table` is the old collection name. */
function readDocument(target, table, id) {
  return withDatabase(target, async (prisma) => {
    if (!/^[0-9a-f-]{36}$/i.test(String(id))) return null;
    const row = await prisma[MODEL_OF[table]].findUnique({
      where: { id: String(id) },
      ...(INCLUDE_OF[table] ? { include: INCLUDE_OF[table] } : {}),
    });
    return plain(row);
  });
}

/** Row count for a table (old collection name), optionally filtered with a Prisma `where`. */
function countDocuments(target, table, where = {}) {
  return withDatabase(target, (prisma) =>
    prisma[MODEL_OF[table]].count({ where }),
  );
}

module.exports = {
  requireHarnessTarget,
  countDocuments,
  deleteDisposableUser,
  withDatabase,
  readDocument,
  MODEL_OF,
  plain,
  EXPECTED_BASE_URL,
};
