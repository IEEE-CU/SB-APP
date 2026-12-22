const { spawn, spawnSync } = require("child_process");

const projectRoot = __dirname;

console.log(" Starting IEEE SB-APP Backend and Frontend servers...\n");

// Backend: disposable Postgres database (dropped on exit) with automatic seeding.
// Needs the dev Postgres container: `docker compose up -d postgres`.
// A shell is only needed on Windows (npm is npm.cmd there). On other systems npm is spawned
// directly, so signals reach npm itself, which passes them on to the server under it. (A
// `/bin/sh -c` wrapper such as dash would swallow the signal and leave the server running.)
const useShell = process.platform === "win32";
const backend = spawn("npm", ["run", "dev:temp", "-w", "backend"], {
  cwd: projectRoot,
  shell: useShell,
  stdio: "inherit",
});

// Frontend: Vite dev server.
const frontend = spawn("npm", ["run", "dev", "-w", "frontend"], {
  cwd: projectRoot,
  shell: useShell,
  stdio: "inherit",
});

// On Windows `shell: true` makes `child.kill()` stop only the shell, not the node process
// under it, so kill the whole tree there. Elsewhere send `signal` to npm, which forwards it.
const stop = (child, signal = "SIGTERM") => {
  if (child.exitCode !== null || child.pid === undefined) return;
  if (process.platform === "win32") {
    spawnSync("taskkill", ["/pid", String(child.pid), "/T", "/F"], {
      stdio: "ignore",
    });
  } else {
    child.kill(signal);
  }
};

let stopping = false;
const exited = new Set();
for (const child of [backend, frontend]) {
  child.on("exit", () => exited.add(child));
}

// Waits up to 10 s for both servers to finish, then forces them to stop and exits.
const finishShutdown = () => {
  const started = Date.now();
  const timer = setInterval(() => {
    const allDone = exited.size === 2;
    if (allDone || Date.now() - started > 10_000) {
      clearInterval(timer);
      stop(backend, "SIGKILL");
      stop(frontend, "SIGKILL");
      process.exit(0);
    }
  }, 200);
};

// Ctrl-C (SIGINT) reaches every process on the terminal, so the backend drops its disposable
// database by itself; sending it a second signal could interrupt that cleanup, so only wait.
// SIGTERM is never sent by the terminal: it means someone signalled the launcher alone
// (`kill <pid>`), so ask both servers to stop now, then wait for them.
const shutdownOnSignal = (signal) => {
  if (stopping) return;
  stopping = true;
  console.log("\n Stopping servers...");
  if (signal === "SIGTERM") {
    stop(backend);
    stop(frontend);
  }
  finishShutdown();
};

// If either server dies (crash, port in use, database unreachable), stop the other one
// instead of leaving a half-working dev setup running. This is a forced stop: if the
// frontend dies first, the backend cannot clean up, so its disposable database stays
// behind (harmless; drop it with `docker compose exec postgres psql ... drop database`).
for (const [name, child] of [
  ["backend", backend],
  ["frontend", frontend],
]) {
  child.on("exit", (code) => {
    if (stopping) return;
    stopping = true;
    console.error(
      `\n The ${name} stopped (exit code ${code}). Stopping the rest...`,
    );
    stop(backend);
    stop(frontend);
    process.exit(code === 0 ? 0 : 1);
  });
}

process.on("SIGINT", () => shutdownOnSignal("SIGINT"));
process.on("SIGTERM", () => shutdownOnSignal("SIGTERM"));
