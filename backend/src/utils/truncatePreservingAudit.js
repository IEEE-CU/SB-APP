"use strict";

/**
 * TRUNCATE ... CASCADE also empties every table that references the truncated ones,
 * and the audit log references users. The schema says the log must outlive its users
 * (ON DELETE SET NULL), so a wipe must not erase it either.
 *
 * Runs inside the caller's transaction: copies the audit rows aside, truncates, then
 * puts them back with the user link cleared and the former user id kept in `details`
 * (the users are gone, so the foreign key could not hold it).
 *
 * `tables` are trusted constants from the calling script, never request input.
 */
async function truncatePreservingAudit(tx, tables) {
  // Take the lock TRUNCATE needs BEFORE copying: a request that commits an audit row
  // between the copy and the TRUNCATE would otherwise lose it. Writers wait here and
  // then insert into the restored table.
  await tx.$executeRawUnsafe(
    `LOCK TABLE "audit_logs" IN ACCESS EXCLUSIVE MODE`,
  );
  await tx.$executeRawUnsafe(
    `CREATE TEMP TABLE "_audit_keep" ON COMMIT DROP AS SELECT * FROM "audit_logs"`,
  );
  await tx.$executeRawUnsafe(
    `TRUNCATE TABLE ${tables.map((t) => `"${t}"`).join(", ")} RESTART IDENTITY CASCADE`,
  );
  await tx.$executeRawUnsafe(
    `INSERT INTO "audit_logs" ("id", "userId", "action", "module", "details", "ipAddress", "userAgent", "createdAt")
     SELECT "id", NULL, "action", "module",
            CASE WHEN "userId" IS NULL OR jsonb_typeof("details") <> 'object' THEN "details"
                 ELSE "details" || jsonb_build_object('erasedUserId', "userId"::text) END,
            "ipAddress", "userAgent", "createdAt"
     FROM "_audit_keep"`,
  );
}

module.exports = { truncatePreservingAudit };
