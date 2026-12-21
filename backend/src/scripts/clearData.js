/**
 * Clears the main application tables.
 *
 * DESTRUCTIVE. Importing this module does nothing; the wipe only runs when the
 * file is executed directly (`node src/scripts/clearData.js`) or when
 * clearAllData() is called explicitly. Before any connection or write the
 * target database is validated and the operation must be explicitly
 * authorized (see utils/dbSafety.js).
 */
require("dotenv").config();
const { getPrisma, disconnectDB } = require("../config/prisma");
const {
  assertDestructiveTargetAllowed,
  assertConnectedToValidatedTarget,
} = require("../utils/dbSafety");
const { truncatePreservingAudit } = require("../utils/truncatePreservingAudit");

// CASCADE also clears every table that references these (tasks, messages, ...).
const TABLES = [
  ["users", "Users"],
  ["societies", "Societies"],
  ["transactions", "Transactions"],
  ["events", "Events"],
  ["projects", "Projects"],
  ["calendar_events", "CalendarEvents"],
  ["announcements", "Announcements"],
];

async function clearAllData({ env = process.env } = {}) {
  // Validate and authorize BEFORE connecting or touching any table.
  const target = assertDestructiveTargetAllowed({
    operation: "clearData",
    env,
  });

  // getPrisma() connects with process.env.DATABASE_URL, so an explicit env that names
  // another server would be validated but never used.
  if (env.DATABASE_URL !== process.env.DATABASE_URL) {
    throw new Error("clearAllData must target the process DATABASE_URL");
  }
  const prisma = getPrisma();
  try {
    const [{ name }] =
      await prisma.$queryRaw`SELECT current_database() AS name`;
    assertConnectedToValidatedTarget(target, name);
    console.log(`Connected to database "${name}"`);

    console.log("\nClearing all tables...\n");
    const counts = [];
    await prisma.$transaction(async (tx) => {
      for (const [table] of TABLES) {
        const rows = await tx.$queryRawUnsafe(
          `SELECT count(*)::int AS n FROM "${table}"`,
        );
        counts.push(rows[0].n);
      }
      // The audit log survives a wipe (users are removed, their trail is not).
      await truncatePreservingAudit(
        tx,
        TABLES.map(([t]) => t),
      );
    });

    counts.forEach((n, i) => {
      console.log(`✅ ${TABLES[i][1]}: ${n} rows deleted`);
    });

    console.log("\n✅ All data cleared successfully!");
    return counts;
  } finally {
    await disconnectDB();
    console.log("\nDatabase connection closed.");
  }
}

module.exports = { clearAllData };

if (require.main === module) {
  clearAllData()
    .then(() => process.exit(0))
    .catch((error) => {
      console.error("❌ Error clearing data:", error.message);
      process.exit(1);
    });
}
