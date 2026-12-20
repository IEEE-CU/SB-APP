#!/usr/bin/env node
const { startTempDatabase } = require("./lib/temp-db");
const { secretForLocalRun } = require("../src/utils/jwtSecret");

if (process.env.NODE_ENV === "production") {
  console.error(
    "This development server refuses to run with NODE_ENV=production.",
  );
  process.exit(1);
}

async function main() {
  console.log("🚀 Creating a disposable PostgreSQL database...");
  const db = await startTempDatabase();
  console.log(
    `📡 Disposable database: ${db.name} (dropped when this process stops)`,
  );

  // Never a literal: a configured valid secret is kept, otherwise a random per-run one is
  // used (tokens do not survive a restart of this disposable local server).
  const { secret, generated } = secretForLocalRun(process.env);
  process.env.JWT_SECRET = secret;
  if (generated)
    console.log(
      "🔑 Using a random per-run JWT secret (JWT_SECRET not set to a valid value).",
    );
  process.env.JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || "8h";
  process.env.NODE_ENV = "development";
  process.env.PORT = process.env.PORT || 5000;

  console.log(
    "🌱 Seeding database with IEEE societies, admins, and sample data...",
  );
  try {
    await require("../src/scripts/seed.js")();
  } catch (err) {
    console.error("❌ Seeding failed:", err);
    await db.stop();
    process.exit(1);
  }
  console.log("✅ Seeding completed. Booting Express server...");
  bootServer();
}

function bootServer() {
  // Require server.js to start express app
  require("../src/server.js");
}

module.exports = { main };

if (require.main === module) {
  main().catch((err) => {
    console.error("❌ Failed to start dev server:", err);
    process.exit(1);
  });
}
