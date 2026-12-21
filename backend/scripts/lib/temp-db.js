"use strict";

// Starts a disposable PostgreSQL database (cloned from the migrated template, see
// ./test-db.js), points DATABASE_URL at it and authorizes exactly that loopback
// target for the destructive scripts. The caller owns it: call stop() when done.
// Replaces the former in-memory MongoDB servers used by the dev/test runners.
const { createTestDatabase, dropTestDatabase } = require("./test-db");
const { registerEphemeralTarget } = require("../../src/utils/dbSafety");

async function startTempDatabase() {
  // Register cleanup BEFORE the clone exists: a signal during CREATE DATABASE must still
  // drop it. createTestDatabase announces the name before it issues the CREATE.
  let pendingName = null;
  let creating = null;
  let db = null;
  let stopping = null;
  const stop = () => (stopping ||= doStop());
  async function doStop() {
    // Let an in-flight creation settle so the drop sees the finished database.
    if (creating) await creating.catch(() => {});
    try {
      await require("../../src/config/prisma").disconnectDB();
    } catch {
      /* already closed */
    }
    const name = db ? db.name : pendingName;
    if (name) await dropTestDatabase(name);
  }

  // Ctrl+C / kill must not leak the database. server.js owns shutdown when it is loaded:
  // it awaits these hooks before exiting. Otherwise the signal handler below does it.
  (globalThis.__sbShutdownHooks ||= []).push(stop);
  for (const signal of ["SIGINT", "SIGTERM"]) {
    process.once(signal, () => {
      if (globalThis.__sbServerOwnsShutdown) return;
      // A failed drop must not look like a clean exit.
      stop().then(
        () => process.exit(0),
        (error) => {
          console.error(
            `failed to drop the temporary database: ${error.message}`,
          );
          process.exit(1);
        },
      );
    });
  }
  creating = createTestDatabase({ onName: (name) => (pendingName = name) });
  try {
    db = await creating;
  } catch (error) {
    await stop().catch(() => {});
    throw error;
  }
  process.env.DATABASE_URL = db.url;
  registerEphemeralTarget(db.url);
  return { ...db, stop };
}

module.exports = { startTempDatabase };
