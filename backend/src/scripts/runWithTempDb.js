const path = require("path");
const { startTempDatabase } = require("../../scripts/lib/temp-db");

async function main() {
  const action = process.argv[2];
  if (!["test", "seed", "dev", "server"].includes(action)) {
    console.log("Usage: node runWithTempDb.js [test|seed|dev]");
    return;
  }

  // Load .env first so the disposable DATABASE_URL set below is not overwritten.
  require("dotenv").config({ path: path.join(__dirname, "../../.env") });
  console.log("🚀 Creating a disposable PostgreSQL database...");
  const db = await startTempDatabase();
  console.log(`📡 Disposable database: ${db.name}`);

  try {
    if (action === "test") {
      console.log("\n--- Running testConnection.js ---");
      await require("./testConnection").testConnection(); // exits the process itself
    } else if (action === "seed") {
      console.log("\n--- Running seed.js ---");
      const seed = require("./seed");
      await seed();
      // Backup/restore verification returns with the pg_dump port.
      console.log("👋 Seed verified against a disposable database.");
    } else {
      console.log("\n--- Seeding disposable DB ---");
      await require("./seed")();
      console.log("\n--- Starting Backend Server with the disposable DB ---");
      require("../server");
      return; // keep running; the database is dropped on SIGINT/SIGTERM
    }
  } catch (err) {
    console.error(err);
    await db.stop();
    process.exit(1);
  }
  await db.stop();
  process.exit(0);
}

module.exports = { main };

if (require.main === module) {
  void main();
}
