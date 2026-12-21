/**
 * Restores a PostgreSQL backup produced by backup.js (pg_restore).
 *
 * DESTRUCTIVE: every object in the backup replaces the matching object in the
 * target database (--clean --if-exists), in ONE transaction, so a failure
 * leaves the database exactly as it was. Importing this module does nothing;
 * the restore only runs when the file is executed directly or performRestore()
 * is called explicitly.
 *
 * Before any change: the target is validated and explicitly authorized (see
 * utils/dbSafety.js), the archive is read with pg_restore --list, it must name
 * the SAME database as the target (no override for cross-database restores),
 * and it must look like this application's data.
 *
 * Stop the application first: open connections block the table replacement.
 */
require("dotenv").config();
const fs = require("fs");
const path = require("path");
const {
  assertDestructiveTargetAllowed,
  DestructiveOperationRefused,
} = require("../utils/dbSafety");
const { connectionFromUrl, runTool } = require("../utils/pgTools");

const BACKUP_DIR = path.join(__dirname, "../../../backups");
const DATABASE_NAME_PATTERN = /^[A-Za-z0-9_.-]{1,63}$/;
// A backup of this application always contains these tables.
const REQUIRED_TABLES = ["users", "roles", "audit_logs"];

const invalidBackup = (message) => {
  throw new DestructiveOperationRefused("INVALID_BACKUP", message);
};

const describeName = (value) => JSON.stringify(String(value).slice(0, 60));

/**
 * Pure: parses `pg_restore --list` output.
 * @returns {{database: string, tableData: string[]}}
 */
function parseArchiveListing(text) {
  const dbMatch = /^;\s+dbname:\s*(.+)$/m.exec(text);
  const database = dbMatch ? dbMatch[1].trim() : "";
  if (!DATABASE_NAME_PATTERN.test(database)) {
    invalidBackup("Backup file does not name a valid source database.");
  }
  const tableData = [];
  for (const line of text.split(/\r?\n/)) {
    const match = /^\d+; \d+ \d+ TABLE DATA (\S+) (\S+) /.exec(line);
    if (match && match[1] === "public") tableData.push(match[2]);
  }
  return { database, tableData };
}

/**
 * Reads an archive without touching any database. Throws INVALID_BACKUP when
 * pg_restore cannot read the file.
 */
async function readArchiveInfo(file, connection, env) {
  const result = await runTool({
    tool: "pg_restore",
    connection,
    env,
    connect: false,
    extraArgs: { before: ["--list"], after: [] },
    stdin: fs.createReadStream(file),
  });
  if (result.code !== 0) {
    invalidBackup("Backup file is not a readable PostgreSQL archive.");
  }
  return parseArchiveListing(result.stdout);
}

/**
 * A backup may only be restored into the database it was taken from. There
 * is intentionally no override: restoring a different database's data would
 * replace this one's contents with foreign data.
 */
function assertBackupMatchesTarget(sourceDatabase, targetDatabase) {
  if (sourceDatabase !== targetDatabase) {
    throw new DestructiveOperationRefused(
      "CROSS_DATABASE_RESTORE",
      `Refusing to restore: the backup was taken from database ${describeName(sourceDatabase)}, which is not the target database ${describeName(targetDatabase)}.`,
    );
  }
}

function assertLooksLikeThisApp(tableData) {
  const missing = REQUIRED_TABLES.filter((t) => !tableData.includes(t));
  if (missing.length > 0) {
    invalidBackup(
      `Backup file does not contain this application's tables (missing: ${missing.join(", ")}).`,
    );
  }
}

function resolveBackupFile(requested, backupDir = BACKUP_DIR) {
  const targetFile = requested;
  if (targetFile && !targetFile.endsWith(".dump")) {
    throw new Error(
      `Unsupported backup file "${targetFile}": expected a .dump file made by npm run backup. Omit the argument to use the newest backup.`,
    );
  }

  if (!targetFile) {
    if (!fs.existsSync(backupDir)) {
      throw new Error("Backups directory does not exist. Run backup first.");
    }
    const files = fs
      .readdirSync(backupDir)
      .filter((f) => f.startsWith("backup-") && f.endsWith(".dump"))
      .map((f) => ({
        name: f,
        time: fs.statSync(path.join(backupDir, f)).mtime.getTime(),
      }))
      .sort((a, b) => b.time - a.time);
    if (files.length === 0) throw new Error("No backup files found.");
    return path.join(backupDir, files[0].name);
  }

  return path.isAbsolute(targetFile)
    ? targetFile
    : path.resolve(process.cwd(), targetFile);
}

async function performRestore({
  file,
  env = process.env,
  backupDir = BACKUP_DIR,
} = {}) {
  // 1. Validate and authorize the target BEFORE anything else.
  const target = assertDestructiveTargetAllowed({ operation: "restore", env });
  if (!target.dbName) {
    throw new DestructiveOperationRefused(
      "NO_DATABASE_NAME",
      "Refusing to run restore: the database URL must name a database explicitly.",
    );
  }
  const connection = connectionFromUrl(env.DATABASE_URL);

  // 2. Read and validate the archive. No database access yet.
  const targetFile = resolveBackupFile(file, backupDir);
  if (!fs.existsSync(targetFile)) {
    throw new Error(`Backup file not found: ${targetFile}`);
  }
  console.log(`📦 Loading backup file: ${targetFile}`);
  const info = await readArchiveInfo(targetFile, connection, env);
  console.log(`- Source Database: ${info.database}`);
  assertBackupMatchesTarget(info.database, target.dbName);
  assertLooksLikeThisApp(info.tableData);

  // 3. Replace everything in one transaction (all or nothing).
  console.log(`- Restoring into database "${target.dbName}"...`);
  const result = await runTool({
    tool: "pg_restore",
    connection,
    env,
    extraArgs: {
      before: [
        "--clean",
        "--if-exists",
        "--single-transaction",
        "--exit-on-error",
        "--no-owner",
        "--no-privileges",
      ],
      after: [],
    },
    stdin: fs.createReadStream(targetFile),
  });
  if (result.code !== 0) {
    throw new DestructiveOperationRefused(
      "RESTORE_FAILED",
      `pg_restore failed (exit ${result.code}); the database was left unchanged. ${result.stderr}`.trim(),
    );
  }

  console.log("\n✅ Database restore completed successfully!");
}

module.exports = {
  performRestore,
  parseArchiveListing,
  readArchiveInfo,
  assertBackupMatchesTarget,
  resolveBackupFile,
};

if (require.main === module) {
  performRestore({ file: process.argv[2] })
    .then(() => process.exit(0))
    .catch((error) => {
      console.error("❌ Restore process failed:", error.message || error);
      process.exit(1);
    });
}
