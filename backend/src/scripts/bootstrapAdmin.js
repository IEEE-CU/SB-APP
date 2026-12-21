/**
 * Production admin bootstrap.
 *
 * Creates the RBAC reference data (roles, permissions, role-permission matrix) and the
 * FIRST administrator (SB Branch Counselor) on an empty database, after
 * `prisma migrate deploy`. It is additive, so unlike seed it is allowed in production.
 *
 * Safety:
 *  - refuses to run when any user already exists (it can never overwrite or add to a
 *    live user base; a second admin is created from inside the app);
 *  - everything happens in one transaction guarded by an advisory lock, so two
 *    concurrent runs cannot both succeed;
 *  - the password is read from the environment only and is never printed or logged.
 *
 * Usage (env): BOOTSTRAP_ADMIN_EMAIL, BOOTSTRAP_ADMIN_PASSWORD (min 15 chars),
 *              optional BOOTSTRAP_ADMIN_NAME. Run: npm run bootstrap:admin
 */

require("dotenv").config();
const bcrypt = require("bcryptjs");
const { getPrisma, disconnectDB } = require("../config/prisma");
const { BCRYPT_ROUNDS } = require("../services/users");
const { ensureRbacDefaults } = require("../db/rbacDefaults");
const { logAudit } = require("../services/auditLogger");

const MIN_PASSWORD_LENGTH = 15; // same rule as register / change-password
const MAX_PASSWORD_LENGTH = 72; // bcrypt ignores everything past 72 bytes
const MAX_EMAIL_LENGTH = 254;
const MAX_NAME_LENGTH = 100;
const ADMIN_ROLE = "sb_branch_counselor";
// Arbitrary constant: serializes concurrent bootstrap runs.
const ADVISORY_LOCK_KEY = 7_315_204_411;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

class BootstrapError extends Error {}

function readInput(env) {
  const email =
    typeof env.BOOTSTRAP_ADMIN_EMAIL === "string"
      ? env.BOOTSTRAP_ADMIN_EMAIL.trim().toLowerCase()
      : "";
  const password = env.BOOTSTRAP_ADMIN_PASSWORD;
  const name =
    (typeof env.BOOTSTRAP_ADMIN_NAME === "string" &&
      env.BOOTSTRAP_ADMIN_NAME.trim()) ||
    "Branch Counselor";

  if (!email || !EMAIL_PATTERN.test(email) || email.length > MAX_EMAIL_LENGTH) {
    throw new BootstrapError(
      "BOOTSTRAP_ADMIN_EMAIL must be set to a valid email address",
    );
  }
  if (typeof password !== "string" || password.length < MIN_PASSWORD_LENGTH) {
    throw new BootstrapError(
      `BOOTSTRAP_ADMIN_PASSWORD must be set and at least ${MIN_PASSWORD_LENGTH} characters`,
    );
  }
  if (Buffer.byteLength(password, "utf8") > MAX_PASSWORD_LENGTH) {
    throw new BootstrapError(
      `BOOTSTRAP_ADMIN_PASSWORD must be at most ${MAX_PASSWORD_LENGTH} bytes (bcrypt limit)`,
    );
  }
  if (name.length > MAX_NAME_LENGTH) {
    throw new BootstrapError(
      `BOOTSTRAP_ADMIN_NAME must be at most ${MAX_NAME_LENGTH} characters`,
    );
  }
  return { email, password, name };
}

async function bootstrapAdmin({ env = process.env, log = console.log } = {}) {
  const { email, password, name } = readInput(env);

  // getPrisma() connects with process.env.DATABASE_URL.
  if (!process.env.DATABASE_URL) {
    throw new BootstrapError("DATABASE_URL must be set");
  }
  if (
    env.DATABASE_URL !== undefined &&
    env.DATABASE_URL !== process.env.DATABASE_URL
  ) {
    throw new BootstrapError("bootstrap must target the process DATABASE_URL");
  }

  const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);
  const prisma = getPrisma();

  return prisma.$transaction(
    async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(${ADVISORY_LOCK_KEY})`;

      const existing = await tx.user.count();
      if (existing > 0) {
        throw new BootstrapError(
          `refusing to bootstrap: the database already has ${existing} user(s). ` +
            "Create further admins from inside the app.",
        );
      }

      const rbac = await ensureRbacDefaults(tx);
      log(
        `RBAC reference data ready (${Object.keys(rbac.roles).length} roles, ` +
          `${Object.keys(rbac.permissions).length} permissions, ${rbac.matrixCreated} matrix rows created)`,
      );

      const user = await tx.user.create({
        data: { email, name, password: passwordHash },
        select: { id: true, email: true },
      });
      await tx.appointment.create({
        data: {
          userId: user.id,
          roleId: rbac.roles[ADMIN_ROLE].id,
          status: "approved",
          proposedById: user.id,
          approvedById: user.id,
        },
      });
      await logAudit({
        user: user.id,
        action: "admin_bootstrap",
        module: "roles_access",
        route: "scripts/bootstrapAdmin",
        method: "CLI",
        result: "allowed",
        reason: "first administrator created on an empty database",
        metadata: { email: user.email, role: ADMIN_ROLE },
        tx,
      });

      log(`Created administrator ${user.email} (${ADMIN_ROLE}).`);
      return { userId: user.id, email: user.email };
    },
    { timeout: 60_000 },
  );
}

async function main() {
  try {
    await bootstrapAdmin();
  } catch (error) {
    // Only our own validation messages are shown verbatim; nothing here contains the password.
    console.error(
      error instanceof BootstrapError
        ? `Bootstrap failed: ${error.message}`
        : `Bootstrap failed: ${error.code || error.name || "unexpected error"}`,
    );
    process.exitCode = 1;
  } finally {
    await disconnectDB().catch(() => {});
  }
}

if (require.main === module) {
  main();
}

module.exports = {
  bootstrapAdmin,
  readInput,
  BootstrapError,
  ADVISORY_LOCK_KEY,
};
