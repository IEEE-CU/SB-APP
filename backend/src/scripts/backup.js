/**
 * Writes a PostgreSQL backup of the configured database (pg_dump, custom
 * format) to the repository-level `backups/` directory (git-ignored).
 *
 * Read-only with respect to the database. Importing this module does nothing;
 * the backup only runs when the file is executed directly or performBackup()
 * is called explicitly. The target must be explicitly configured and name a
 * database (no silent default). See utils/pgTools.js for how pg_dump is found.
 *
 * The file is written under a temporary name, checked with pg_restore --list,
 * and only then given its final name, so a failed or truncated dump never
 * looks like a backup and an existing backup is never overwritten.
 *
 * NOTE: the dump contains the `users` table with bcrypt password hashes, so
 * the resulting file must be treated as sensitive.
 */
require("dotenv").config();
const fs = require("fs");
const path = require("path");
const { once } = require("events");
const { finished } = require("stream/promises");
const {
  assertExplicitTarget,
  DestructiveOperationRefused,
} = require("../utils/dbSafety");
const { connectionFromUrl, runTool } = require("../utils/pgTools");
const { readArchiveInfo } = require("./restore");

const BACKUP_DIR = path.join(__dirname, "../../../backups");

const failed = (code, message) => {
  throw new DestructiveOperationRefused(code, message);
};

const performBackup = async ({
  env = process.env,
  backupDir = BACKUP_DIR,
} = {}) => {
  const target = assertExplicitTarget({ operation: "backup", env });
  if (!target.dbName) {
    failed(
      "NO_DATABASE_NAME",
      "Refusing to run backup: the database URL must name a database explicitly.",
    );
  }
  const connection = connectionFromUrl(env.DATABASE_URL);

  console.log(
    `📦 Starting PostgreSQL backup of database "${target.dbName}"...`,
  );

  fs.mkdirSync(backupDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const finalPath = path.join(
    backupDir,
    `backup-${target.dbName}-${stamp}.dump`,
  );
  const partialPath = `${finalPath}.partial`;

  // Flag "wx": fail instead of overwriting anything.
  const out = fs.createWriteStream(partialPath, { flags: "wx", mode: 0o600 });
  // Only remove the partial file if THIS invocation created it; an EEXIST
  // refusal means it belongs to a competing backup.
  let createdPartial = false;
  try {
    await once(out, "open");
    createdPartial = true;
    const result = await runTool({
      tool: "pg_dump",
      connection,
      env,
      extraArgs: {
        before: ["--format=custom", "--no-owner", "--no-privileges"],
        after: [],
      },
      stdout: out,
    });
    // stdout was piped into the file and ends it; wait until it is flushed.
    await finished(out);
    if (result.code !== 0) {
      failed(
        "BACKUP_FAILED",
        `pg_dump failed (exit ${result.code}). ${result.stderr}`.trim(),
      );
    }

    // A dump that pg_restore cannot read is not a backup.
    const info = await readArchiveInfo(partialPath, connection, env);
    if (info.database !== target.dbName) {
      failed(
        "BACKUP_FAILED",
        "The finished archive does not name the backed-up database.",
      );
    }

    // linkSync fails if the destination exists (atomic no-replace publish).
    try {
      fs.linkSync(partialPath, finalPath);
    } catch (error) {
      if (error.code === "EEXIST") {
        failed("BACKUP_EXISTS", "Backup file already exists; not overwriting.");
      }
      throw error;
    }
    fs.rmSync(partialPath, { force: true });
  } catch (error) {
    out.destroy();
    if (createdPartial) fs.rmSync(partialPath, { force: true });
    throw error;
  }

  console.log(`\n✅ Backup completed successfully!`);
  console.log(`📂 Saved to: ${finalPath}`);
  return finalPath;
};

module.exports = { performBackup };

if (require.main === module) {
  performBackup()
    .then(() => process.exit(0))
    .catch((error) => {
      console.error("❌ Backup process failed:", error.message || error);
      process.exit(1);
    });
}
