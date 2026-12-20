#!/usr/bin/env node
"use strict";

/**
 * Checks that docs/rbac-matrix.json matches what the seed actually grants.
 *
 * Creates a disposable PostgreSQL database (see scripts/lib/temp-db.js), runs src/scripts/seed.js against it, then compares each
 * role's `<module>:view` accessLevel (missing grant = "none") with the matrix document. Reads the
 * database directly, so there is no HTTP and no access-check rate limit. Nothing persistent is
 * touched. Exit code 0 = in sync, 1 = mismatch or failure.
 *
 *   node scripts/verify-rbac-seed.js
 *
 * Needs the dev Postgres reachable (TEST_DATABASE_ADMIN_URL or the docker-compose default).
 */

const path = require("path");

process.env.NODE_ENV = "test";
process.env.JWT_SECRET = require("crypto").randomBytes(32).toString("hex");

const BACKEND = path.join(__dirname, "..");
const matrix = require(path.join(BACKEND, "..", "docs", "rbac-matrix.json"));

async function main() {
  const { startTempDatabase } = require(
    path.join(BACKEND, "scripts", "lib", "temp-db"),
  );
  const db = await startTempDatabase();
  try {
    const log = console.log;
    console.log = () => {};
    try {
      await require(path.join(BACKEND, "src", "scripts", "seed"))();
    } finally {
      console.log = log;
    }

    const { getPrisma } = require(
      path.join(BACKEND, "src", "config", "prisma"),
    );
    const prisma = getPrisma();
    const roles = await prisma.role.findMany();
    const grants = await prisma.rolePermission.findMany({
      where: { permission: { action: "view" } },
      include: { permission: true },
    });
    const nameByRole = new Map(roles.map((r) => [r.id, r.name]));
    const actual = Object.fromEntries(roles.map((r) => [r.name, {}]));
    for (const g of grants) {
      const roleName = nameByRole.get(g.roleId);
      if (roleName) actual[roleName][g.permission.module] = g.accessLevel;
    }

    const problems = [];
    for (const r of Object.keys(matrix)) {
      if (!actual[r]) problems.push(`role in matrix but not seeded: ${r}`);
    }
    for (const r of Object.keys(actual)) {
      if (!matrix[r]) problems.push(`role seeded but not in matrix: ${r}`);
    }
    for (const [role, modules] of Object.entries(matrix)) {
      if (!actual[role]) continue;
      for (const [mod, expected] of Object.entries(modules)) {
        const got = actual[role][mod] || "none";
        if (got !== expected) {
          problems.push(`${role}.${mod}: matrix=${expected} seed=${got}`);
        }
      }
    }

    if (problems.length) {
      console.error(
        `RBAC matrix is out of sync with the seed (${problems.length}):`,
      );
      for (const p of problems) console.error(`  - ${p}`);
      return 1;
    }
    console.log(
      `RBAC matrix OK: ${Object.keys(matrix).length} roles x ${Object.keys(Object.values(matrix)[0]).length} modules match the seed.`,
    );
    return 0;
  } finally {
    await db.stop().catch(() => {});
  }
}

main().then(
  (code) => process.exit(code),
  (err) => {
    console.error("verify-rbac-seed failed:", err.message);
    process.exit(1);
  },
);
