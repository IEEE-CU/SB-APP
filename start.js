const { spawn } = require("child_process");

const projectRoot = __dirname;

console.log(" Starting IEEE SB-APP Backend and Frontend servers...\n");

// Spawn Backend Server with In-Memory DB & automatic seeding
const backend = spawn("npm", ["run", "dev:memory", "-w", "backend"], {
  cwd: projectRoot,
  shell: true,
  stdio: "inherit",
});

// Spawn Frontend Server
const frontend = spawn("npm", ["run", "dev", "-w", "frontend"], {
  cwd: projectRoot,
  shell: true,
  stdio: "inherit",
});

const cleanup = () => {
  console.log("\n Stopping servers...");
  backend.kill();
  frontend.kill();
  process.exit();
};

process.on("SIGINT", cleanup);
process.on("SIGTERM", cleanup);
