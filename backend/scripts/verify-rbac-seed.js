#!/usr/bin/env node
"use strict";

/**
 * Checks that docs/rbac-matrix.json matches what the seed actually grants.
 *
 * Starts a throwaway in-memory MongoDB, runs src/scripts/seed.js against it, then compares each
 * role's `<module>:view` accessLevel (missing grant = "none") with the matrix document. Reads the
 * database directly, so there is no HTTP and no access-check rate limit. Nothing persistent is
 * touched. Exit code 0 = in sync, 1 = mismatch or failure.
 *
 *   node scripts/verify-rbac-seed.js
 *
 * Uses MONGOMS_VERSION from the environment if set (CI pins 7.0.24).
 */

const path = require("path");

process.env.NODE_ENV = "test";
process.env.JWT_SECRET = require("crypto").randomBytes(32).toString("hex");

const BACKEND = path.join(__dirname, "..");
const matrix = require(path.join(BACKEND, "..", "docs", "rbac-matrix.json"));

async function main() {
  const { MongoMemoryServer } = require("mongodb-memory-server");
  // Same pinned version and cache dir as the integration harness and CI's cache step, so this
  // never triggers a fresh mongod download when the cached binary is present.
  const { MONGOD_VERSION } = require(
    path.join(BACKEND, "test", "integration", "helpers", "fixtures"),
  );
  const downloadDir = path.join(
    require("os").homedir(),
    ".cache",
    "mongodb-binaries",
  );
  const mongoServer = await MongoMemoryServer.create({
    binary: { version: MONGOD_VERSION, downloadDir },
  });
  const uri = mongoServer.getUri();
  process.env.MONGODB_URI = uri;
  require(
    path.join(BACKEND, "src", "utils", "dbSafety"),
  ).registerEphemeralTarget(uri);
  const mongoose = require("mongoose");
  try {
    await mongoose.connect(uri);
    const log = console.log;
    console.log = () => {};
    try {
      await require(path.join(BACKEND, "src", "scripts", "seed"))();
    } finally {
      console.log = log;
    }

    const db = mongoose.connection.db;
    const roles = await db.collection("roles").find({}).toArray();
    const perms = await db
      .collection("permissions")
      .find({ action: "view" })
      .toArray();
    const grants = await db.collection("rolepermissions").find({}).toArray();
    const moduleByPerm = new Map(perms.map((p) => [String(p._id), p.module]));
    const nameByRole = new Map(roles.map((r) => [String(r._id), r.name]));
    const actual = Object.fromEntries(roles.map((r) => [r.name, {}]));
    for (const g of grants) {
      const roleName = nameByRole.get(String(g.role));
      const mod = moduleByPerm.get(String(g.permission));
      if (roleName && mod) actual[roleName][mod] = g.accessLevel;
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
    await mongoose.disconnect().catch(() => {});
    await mongoServer.stop().catch(() => {});
  }
}

main().then(
  (code) => process.exit(code),
  (err) => {
    console.error("verify-rbac-seed failed:", err.message);
    process.exit(1);
  },
);
