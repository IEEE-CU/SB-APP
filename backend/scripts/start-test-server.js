#!/usr/bin/env node
// Boots the backend against a disposable PostgreSQL database (cloned from the migrated
// template) and seeds fixture users (ADMIN + OFFICE_BEARER) so contract tests and the
// RBAC matrix script can log in and exercise real, role-gated endpoints.
const { startTempDatabase } = require("./lib/temp-db");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { TEST_USERS } = require("../test/fixtures");
const { secretForLocalRun } = require("../src/utils/jwtSecret");

if (process.env.NODE_ENV === "production") {
  console.error("This test server refuses to run with NODE_ENV=production.");
  process.exit(1);
}

// Written once seeding finishes so CI can wait for fixtures, not just /health.
const READY_FILE =
  process.env.TEST_READY_FILE ||
  path.join(os.tmpdir(), "sb-app-test-server.ready");

async function main() {
  fs.rmSync(READY_FILE, { force: true });
  await startTempDatabase(); // sets DATABASE_URL and authorizes exactly that target
  // Never a literal: a configured valid secret is kept, otherwise a random per-run one is
  // used. Nothing reads the secret back: the contract tests log in through the API.
  process.env.JWT_SECRET = secretForLocalRun(process.env).secret;
  process.env.JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || "1h";
  process.env.NODE_ENV = process.env.NODE_ENV || "test";
  require("../src/config/testOverrides").enableTestRateLimits();
  process.env.PORT = process.env.PORT || 5000;

  // server.js starts listening as a side effect of being required.
  require("../src/server.js");

  const { prisma, connectDB } = require("../src/config/prisma");
  const { createUser } = require("../src/services/users");
  await connectDB();

  const adminUser = await createUser({
    email: TEST_USERS.admin.email,
    password: TEST_USERS.admin.password,
    name: "Test Admin",
  });
  const officeBearerUser = await createUser({
    email: TEST_USERS.officeBearer.email,
    password: TEST_USERS.officeBearer.password,
    name: "Test Office Bearer",
  });

  const adminRole = await prisma.role.create({
    data: {
      name: "sb_branch_counselor",
      displayName: "SB Branch Counselor",
      level: "super_admin",
      scope: "global",
      isSystemRole: true,
    },
  });
  const officeBearerRole = await prisma.role.create({
    data: {
      name: "office_bearer",
      displayName: "Office Bearer",
      level: "office_bearer",
      scope: "global",
      isSystemRole: true,
    },
  });

  const announcementCreate = await prisma.permission.create({
    data: {
      module: "announcements",
      action: "create",
      key: "announcements:create",
    },
  });
  const announcementDelete = await prisma.permission.create({
    data: {
      module: "announcements",
      action: "delete",
      key: "announcements:delete",
    },
  });

  await prisma.rolePermission.createMany({
    data: [
      {
        roleId: adminRole.id,
        permissionId: announcementCreate.id,
        accessLevel: "full",
      },
      {
        roleId: adminRole.id,
        permissionId: announcementDelete.id,
        accessLevel: "full",
      },
      {
        roleId: officeBearerRole.id,
        permissionId: announcementCreate.id,
        accessLevel: "limited_own_scope",
      },
      {
        roleId: officeBearerRole.id,
        permissionId: announcementDelete.id,
        accessLevel: "limited_own_scope",
      },
    ],
  });

  await prisma.appointment.createMany({
    data: [
      {
        userId: adminUser.id,
        roleId: adminRole.id,
        status: "approved",
        proposedById: adminUser.id,
        approvedById: adminUser.id,
      },
      {
        userId: officeBearerUser.id,
        roleId: officeBearerRole.id,
        status: "approved",
        proposedById: adminUser.id,
        approvedById: adminUser.id,
      },
    ],
  });

  console.log(
    `Seeded test fixture users (${TEST_USERS.admin.email}, ${TEST_USERS.officeBearer.email}).`,
  );
  fs.writeFileSync(READY_FILE, "ready");
}

module.exports = { main };

if (require.main === module) {
  main().catch((err) => {
    console.error("Failed to start test server:", err);
    process.exit(1);
  });
}
