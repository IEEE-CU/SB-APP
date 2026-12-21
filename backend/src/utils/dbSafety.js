/**
 * Safety checks for scripts that delete or replace database contents
 * (seed, clearData, restore).
 *
 * The policy fails closed. A destructive operation is permitted only when ALL
 * of the following hold:
 *
 *   1. A database URL is explicitly configured (DATABASE_URL), non-empty and
 *      parseable. There is no fallback to a default database.
 *   2. The environment is not production (NODE_ENV).
 *   3. The target is not a known hosted/production style target (managed
 *      Postgres hosts such as RDS, Supabase, Neon, Azure, or a database name
 *      that looks like production).
 *   4. The operator has authorized the operation for THIS database by setting
 *      ALLOW_DESTRUCTIVE_DB_OPS to the exact database name in the URL.
 *      NODE_ENV=test and localhost URLs are not authorization.
 *
 * The one exception is a disposable database that the current process created
 * itself (the integration harness and the per-test-file template clones): the
 * process that created it registers its URL with registerEphemeralTarget(),
 * which authorizes exactly that URL, in this process only (nothing is written
 * to the environment).
 *
 * Error messages never include the URL, credentials or query string.
 */

const AUTHORIZATION_ENV_VAR = "ALLOW_DESTRUCTIVE_DB_OPS";

class DestructiveOperationRefused extends Error {
  constructor(code, message) {
    super(message);
    this.name = "DestructiveOperationRefused";
    this.code = code;
  }
}

const refuse = (code, message) => {
  throw new DestructiveOperationRefused(code, message);
};

// Backup and restore still talk to MongoDB, while this module validates a
// PostgreSQL DATABASE_URL. Validating one target and then connecting to another
// would defeat the guard, so both commands refuse until they are ported to
// PostgreSQL (migration phase 6).
const refuseUntilPostgresPort = (operation) =>
  refuse(
    "NOT_AVAILABLE",
    `Refusing to run ${operation}: it still targets MongoDB and is being ported to PostgreSQL. Nothing was changed.`,
  );

const ephemeralTargets = new Set();

const LOOPBACK_HOSTS = new Set(["127.0.0.1", "localhost", "::1", "[::1]"]);

// Hosted database services that are production by default.
const HOSTED_HOST_PATTERNS = [
  /\.rds\.amazonaws\.com$/i, // Amazon RDS / Aurora
  /\.amazonaws\.com$/i,
  /\.supabase\.(co|com)$/i,
  /\.pooler\.supabase\.com$/i,
  /\.neon\.tech$/i,
  /\.database\.azure\.com$/i, // Azure Database for PostgreSQL
  /\.postgres\.database\.azure\.com$/i,
  /\.render\.com$/i,
  /\.railway\.app$/i,
  /\.elephantsql\.com$/i,
  /\.aivencloud\.com$/i,
  /\.cockroachlabs\.cloud$/i,
  /\.googleapis\.com$/i,
];

// Heuristic only: a name that announces itself as production is refused even
// if someone authorized it. The primary control is the explicit authorization.
const PRODUCTION_NAME_PATTERN = /(^|[-_.])(prod|production|live)([-_.]|$)/i;

const VALID_DB_NAME = /^[A-Za-z0-9_.-]{1,63}$/;
const VALID_HOST = /^[A-Za-z0-9._\-[\]:]+$/;
const URL_PATTERN =
  /^(postgres(?:ql)?):\/\/(?:([^@/?#]*)@)?([^/?#]+)(?:\/([^?#]*))?(?:\?([^#]*))?$/;

/**
 * Registers a URL belonging to a disposable database that this process
 * created. Authorizes exactly that URL.
 */
function registerEphemeralTarget(url) {
  if (typeof url !== "string" || url.trim() === "") {
    throw new TypeError("registerEphemeralTarget requires a non-empty URL");
  }
  ephemeralTargets.add(url.trim());
}

function clearEphemeralTargets() {
  ephemeralTargets.clear();
}

/**
 * Parses a PostgreSQL URL without ever echoing it. Throws a refusal for a
 * missing or malformed value.
 */
function parseDatabaseUrl(url) {
  if (typeof url !== "string" || url.trim() === "") {
    refuse(
      "MISSING_URI",
      "No database URL is configured (DATABASE_URL). Refusing to proceed.",
    );
  }

  const match = URL_PATTERN.exec(url.trim());
  if (!match) {
    refuse(
      "MALFORMED_URI",
      "The configured database URL is not a valid postgresql:// URL. Refusing to proceed.",
    );
  }

  // These query parameters change where the driver connects, so the authority part alone would
  // not describe the real target (postgresql://localhost/x?host=db.example.com). Refuse them.
  if (match[5]) {
    const TARGET_PARAMS = new Set([
      "host",
      "hostaddr",
      "port",
      "dbname",
      "database",
      "service",
      "servicefile",
    ]);
    for (const pair of match[5].split("&")) {
      let key = pair.split("=")[0];
      try {
        key = decodeURIComponent(key);
      } catch {
        /* keep raw key */
      }
      if (TARGET_PARAMS.has(key.trim().toLowerCase())) {
        refuse(
          "MALFORMED_URI",
          "The configured database URL overrides its host or database in the query string. Refusing to proceed.",
        );
      }
    }
  }

  const hosts = match[3]
    .split(",")
    .map((h) => h.trim())
    .filter(Boolean);
  if (hosts.length === 0 || !hosts.every((h) => VALID_HOST.test(h))) {
    refuse(
      "MALFORMED_URI",
      "The configured database URL has no valid host. Refusing to proceed.",
    );
  }

  let dbName = null;
  if (match[4]) {
    try {
      dbName = decodeURIComponent(match[4]);
    } catch {
      refuse(
        "MALFORMED_URI",
        "The configured database URL has an invalid database name. Refusing to proceed.",
      );
    }
  }

  return {
    hosts,
    dbName: dbName || null,
  };
}

function isProductionEnv(env) {
  const value = String((env && env.NODE_ENV) || "")
    .trim()
    .toLowerCase();
  return value === "production" || value === "prod";
}

function stripPort(host) {
  if (host.startsWith("[")) return host.replace(/^(\[[^\]]+\]).*$/, "$1");
  const idx = host.lastIndexOf(":");
  return idx > -1 ? host.slice(0, idx) : host;
}

/**
 * Throws DestructiveOperationRefused unless a destructive operation against
 * the configured database is explicitly permitted.
 *
 * @param {object}  options
 * @param {string}  options.operation - Label used in messages (e.g. "seed")
 * @param {object} [options.env]      - Environment (defaults to process.env)
 * @param {string} [options.uri]      - URL override (defaults to env.DATABASE_URL)
 * @returns {{operation: string, dbName: string|null, ephemeral: boolean}}
 */
function assertDestructiveTargetAllowed({
  operation,
  env = process.env,
  uri,
} = {}) {
  const label = operation || "destructive operation";
  const configuredUrl = uri === undefined ? env.DATABASE_URL : uri;

  if (isProductionEnv(env)) {
    refuse(
      "PRODUCTION_ENVIRONMENT",
      `Refusing to run ${label}: NODE_ENV indicates a production environment.`,
    );
  }

  const target = parseDatabaseUrl(configuredUrl);
  const ephemeral = ephemeralTargets.has(String(configuredUrl).trim());

  if (ephemeral) {
    if (!target.hosts.every((h) => LOOPBACK_HOSTS.has(stripPort(h)))) {
      refuse(
        "EPHEMERAL_TARGET_NOT_LOCAL",
        `Refusing to run ${label}: the registered disposable target is not a loopback address.`,
      );
    }
    return { operation: label, dbName: target.dbName, ephemeral: true };
  }

  if (
    target.hosts.some((h) =>
      HOSTED_HOST_PATTERNS.some((p) => p.test(stripPort(h))),
    )
  ) {
    refuse(
      "PRODUCTION_TARGET",
      `Refusing to run ${label}: the database target looks like a hosted/production service.`,
    );
  }

  if (!target.dbName) {
    refuse(
      "NO_DATABASE_NAME",
      `Refusing to run ${label}: the database URL must name a database explicitly (no default database).`,
    );
  }

  if (!VALID_DB_NAME.test(target.dbName)) {
    refuse(
      "INVALID_DATABASE_NAME",
      `Refusing to run ${label}: the database name is not valid.`,
    );
  }

  if (PRODUCTION_NAME_PATTERN.test(target.dbName)) {
    refuse(
      "PRODUCTION_TARGET",
      `Refusing to run ${label}: the database name looks like a production database.`,
    );
  }

  const authorization = env[AUTHORIZATION_ENV_VAR];
  if (typeof authorization !== "string" || authorization === "") {
    refuse(
      "AUTHORIZATION_REQUIRED",
      `Refusing to run ${label}: authorization required. Set ${AUTHORIZATION_ENV_VAR} to the exact name of the database to be modified ("${target.dbName}") to proceed.`,
    );
  }

  if (authorization !== target.dbName) {
    refuse(
      "AUTHORIZATION_MISMATCH",
      `Refusing to run ${label}: ${AUTHORIZATION_ENV_VAR} does not match the target database name.`,
    );
  }

  return { operation: label, dbName: target.dbName, ephemeral: false };
}

/**
 * After connecting, confirms the live connection is the database that was
 * validated, before the first destructive write.
 */
function assertConnectedToValidatedTarget(validated, connectedName) {
  if (validated && validated.dbName && connectedName !== validated.dbName) {
    refuse(
      "TARGET_MISMATCH",
      `Refusing to run ${validated.operation}: the connected database does not match the validated target.`,
    );
  }
}

/**
 * For read-only utilities (backup): require an explicit, parseable target
 * instead of silently using an unset or malformed value.
 */
function assertExplicitTarget({ operation, env = process.env, uri } = {}) {
  const configuredUrl = uri === undefined ? env.DATABASE_URL : uri;
  const target = parseDatabaseUrl(configuredUrl);
  return { operation: operation || "operation", dbName: target.dbName };
}

module.exports = {
  AUTHORIZATION_ENV_VAR,
  DestructiveOperationRefused,
  assertDestructiveTargetAllowed,
  assertConnectedToValidatedTarget,
  assertExplicitTarget,
  refuseUntilPostgresPort,
  parseDatabaseUrl,
  registerEphemeralTarget,
  clearEphemeralTargets,
};
