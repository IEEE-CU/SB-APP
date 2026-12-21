const { spawn, spawnSync } = require("child_process");

const projectRoot = __dirname;

console.log(" Starting IEEE SB-APP Backend and Frontend servers...\n");

// Backend: disposable Postgres database (dropped on exit) with automatic seeding.
// Needs the dev Postgres container: `docker compose up -d postgres`.
const backend = spawn("npm", ["run", "dev:temp", "-w", "backend"], {
  cwd: projectRoot,
  shell: true,
  stdio: "inherit",
});

// Frontend: Vite dev server.
const frontend = spawn("npm", ["run", "dev", "-w", "frontend"], {
  cwd: projectRoot,
  shell: true,
  stdio: "inherit",
});

// `shell: true` makes `child.kill()` stop only the shell, not the node process under it.
// On Windows kill the whole tree so no server (and no temp database) is left behind.
const stop = (child) => {
  if (child.exitCode !== null || child.pid === undefined) return;
  if (process.platform === "win32") {
    spawnSync("taskkill", ["/pid", String(child.pid), "/T", "/F"], {
      stdio: "ignore",
    });
  } else {
    child.kill("SIGTERM");
  }
};

let stopping = false;
const exited = new Set();
for (const child of [backend, frontend]) {
  child.on("exit", () => exited.add(child));
}

// Ctrl-C reaches every process on the console, so the backend drops its disposable database
// by itself. Wait for both servers to finish (up to 10 s) before forcing anything.
const shutdownOnSignal = () => {
  if (stopping) return;
  stopping = true;
  console.log("\n Stopping servers...");
  const started = Date.now();
  const timer = setInterval(() => {
    const allDone = exited.size === 2;
    if (allDone || Date.now() - started > 10_000) {
      clearInterval(timer);
      stop(backend);
      stop(frontend);
      process.exit(0);
    }
  }, 200);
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

process.on("SIGINT", shutdownOnSignal);
process.on("SIGTERM", shutdownOnSignal);
