/**
 * Runs the PostgreSQL client tools (pg_dump, pg_restore) for backup.js and
 * restore.js.
 *
 * How the tool is found, in order:
 *   1. PG_DUMP_BIN / PG_RESTORE_BIN: absolute path to a host binary.
 *   2. PG_DOCKER_CONTAINER: name of a running container that has the tools
 *      (the compose postgres container). Only loopback targets, and only when
 *      the container publishes the target's port, so the tool cannot silently
 *      reach a different server than the one DATABASE_URL names.
 *   3. The tool on PATH.
 *
 * Nothing is run through a shell. The password travels only in the PGPASSWORD
 * environment variable of the child, never on a command line, in a log or in
 * an error message.
 */
const { spawn, spawnSync } = require("child_process");
const path = require("path");
const { DestructiveOperationRefused } = require("./dbSafety");

// "localhost" is deliberately absent: it can resolve to 127.0.0.1 or ::1, so
// it cannot be tied to the address a container publishes.
const LOOPBACK = new Set(["127.0.0.1", "::1"]);
const CONTAINER_NAME = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,127}$/;
const MAX_STDERR = 4000;
const TOOL_ENV_VAR = { pg_dump: "PG_DUMP_BIN", pg_restore: "PG_RESTORE_BIN" };

const unavailable = (message) => {
  throw new DestructiveOperationRefused("PG_TOOL_UNAVAILABLE", message);
};

/** Connection details parsed from a validated PostgreSQL URL. */
function connectionFromUrl(rawUrl) {
  const url = new URL(
    String(rawUrl)
      .trim()
      .replace(/^postgres:/, "postgresql:"),
  );
  const dbName = decodeURIComponent(url.pathname.replace(/^\//, ""));
  return {
    host: url.hostname.replace(/^\[(.*)\]$/, "$1"),
    port: url.port || "5432",
    user: decodeURIComponent(url.username || ""),
    password: decodeURIComponent(url.password || ""),
    dbName,
    sslmode: url.searchParams.get("sslmode") || "",
  };
}

function probeOnPath(tool) {
  const result = spawnSync(tool, ["--version"], {
    encoding: "utf8",
    windowsHide: true,
  });
  return !result.error && result.status === 0;
}

/** True when a published address ("127.0.0.1", "0.0.0.0", "::", "::1") serves host. */
function publishedAddressServes(address, host) {
  if (address === host) return true;
  if (address === "0.0.0.0") return host === "127.0.0.1";
  if (address === "::") return host === "::1";
  return false;
}

function containerPublishes(container, host, port) {
  const result = spawnSync("docker", ["port", container, "5432/tcp"], {
    encoding: "utf8",
    windowsHide: true,
  });
  if (result.error || result.status !== 0) return false;
  return result.stdout.split(/\r?\n/).some((line) => {
    const m = /^\s*(?:\[([^\]]+)\]|([^:\s]+)):(\d+)\s*$/.exec(line);
    if (!m || m[3] !== String(port)) return false;
    return publishedAddressServes(m[1] || m[2], host);
  });
}

/**
 * @returns {{command: string, prefix: string[], inContainer: boolean}}
 */
function resolveTool(tool, connection, env = process.env) {
  const binVar = TOOL_ENV_VAR[tool];
  const bin = env[binVar];
  if (bin) {
    if (!path.isAbsolute(bin)) {
      unavailable(`${binVar} must be an absolute path.`);
    }
    return { command: bin, prefix: [], inContainer: false };
  }

  const container = env.PG_DOCKER_CONTAINER;
  if (container) {
    if (!CONTAINER_NAME.test(container)) {
      unavailable("PG_DOCKER_CONTAINER is not a valid container name.");
    }
    if (!LOOPBACK.has(connection.host)) {
      unavailable(
        "PG_DOCKER_CONTAINER can only be used when DATABASE_URL names 127.0.0.1 or [::1] explicitly (not localhost).",
      );
    }
    if (!containerPublishes(container, connection.host, connection.port)) {
      unavailable(
        `The container "${container}" is not running or does not publish ${connection.host}:${connection.port}, so it is not the server DATABASE_URL points at.`,
      );
    }
    return {
      command: "docker",
      prefix: [
        "exec",
        "-i",
        "-e",
        "PGPASSWORD",
        "-e",
        "PGSSLMODE",
        container,
        tool,
      ],
      inContainer: true,
    };
  }

  if (probeOnPath(tool)) {
    return { command: tool, prefix: [], inContainer: false };
  }
  return unavailable(
    `${tool} was not found. Install the PostgreSQL client tools, or set ${binVar} to its absolute path, or set PG_DOCKER_CONTAINER to the running postgres container (for example the compose postgres container).`,
  );
}

function connectionArgs(connection, resolved) {
  // Inside a container the server is always at its own loopback, port 5432.
  const host = resolved.inContainer ? "127.0.0.1" : connection.host;
  const port = resolved.inContainer ? "5432" : connection.port;
  const args = ["-h", host, "-p", port];
  if (connection.user) args.push("-U", connection.user);
  args.push("-w", "-d", connection.dbName);
  return args;
}

function childEnv(connection) {
  const env = {};
  for (const key of ["PATH", "Path", "SystemRoot", "TEMP", "TMP", "HOME"]) {
    if (process.env[key]) env[key] = process.env[key];
  }
  env.PGPASSWORD = connection.password;
  if (connection.sslmode) env.PGSSLMODE = connection.sslmode;
  return env;
}

/**
 * Runs a resolved tool. `stdin` (a readable stream) is piped to the child and
 * `stdout` (a writable stream) receives its output; otherwise stdout is
 * collected as text. connect:false omits the connection arguments (for
 * pg_restore --list, which only reads the archive). Resolves { code, stdout, stderr }; never rejects on a
 * non-zero exit.
 */
function runTool({
  tool,
  connection,
  extraArgs,
  env,
  stdin,
  stdout,
  connect = true,
}) {
  const resolved = resolveTool(tool, connection, env);
  const args = [
    ...resolved.prefix,
    ...extraArgs.before,
    ...(connect ? connectionArgs(connection, resolved) : []),
    ...extraArgs.after,
  ];

  return new Promise((resolve, reject) => {
    const child = spawn(resolved.command, args, {
      env: childEnv(connection),
      stdio: [stdin ? "pipe" : "ignore", "pipe", "pipe"],
      windowsHide: true,
    });

    let stderr = "";
    let collected = "";
    child.stderr.on("data", (chunk) => {
      if (stderr.length < MAX_STDERR) stderr += chunk.toString("utf8");
    });
    if (stdout) {
      // A failing destination (disk full, closed file) must stop the child and
      // reject, so the caller's cleanup runs.
      stdout.on("error", (error) => {
        child.kill();
        reject(error);
      });
      child.stdout.pipe(stdout);
    } else {
      child.stdout.on("data", (chunk) => {
        collected += chunk.toString("utf8");
      });
    }
    if (stdin) {
      stdin.on("error", reject);
      child.stdin.on("error", () => {});
      stdin.pipe(child.stdin);
    }
    child.on("error", reject);
    child.on("close", (code) => {
      resolve({
        code,
        stdout: collected,
        stderr: stderr.slice(0, MAX_STDERR).trim(),
      });
    });
  });
}

module.exports = { connectionFromUrl, resolveTool, runTool };
