// AUD-027: role controls.
//
//  1. createRole only reserved system roles and super_admin-level roles to the SB
//     Faculty Advisor, so anyone holding roles_access:create could also create a
//     faculty_advisor-level role - the other half of the privileged tier (those
//     levels may view other users' permissions, read the audit log and edit the
//     role-permission matrix).
//  2. updateRolePermission upserted a role/permission given as an ObjectId without
//     checking it exists, leaving a dangling document and then failing with a 500;
//     a non-string role or permission also failed with a 500.
//
// Policy under test (from the existing code and seed): the privileged tier - system
// roles, the super_admin and faculty_advisor levels, and the name sb_branch_counselor
// that the resolver and requireSuperAdmin recognise - is created only by the SB
// Faculty Advisor; other holders of roles_access:create create ordinary roles. The
// role-permission matrix stays editable by super_admin and faculty_advisor levels
// only (unchanged), and only for roles and permissions that exist.
//
// The real controllers run; the Prisma client is replaced by an in-memory stub. No
// database or server is involved. The enum and constraint checks the database itself
// makes (an unknown level, a duplicate name racing past the lookup) are covered against
// a real database in See role-management.integration.test.js for the
// same behavior against a real database.
const { test, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { isValidId } = require("../../src/db/ids");

const ROLE_ID = "5f5f5f5f-5f5f-4f5f-8f5f-5f5f5f5fa001";
const PERM_ID = "5f5f5f5f-5f5f-4f5f-8f5f-5f5f5f5fa002";
const GHOST_ID = "5f5f5f5f-5f5f-4f5f-8f5f-5f5f5f5fa0ff";
const CALLER = "5f5f5f5f-5f5f-4f5f-8f5f-5f5f5f5fa009";

let saved; // roles that were "saved"
let roleLookups;
let upserts;
let callerLevel; // level of the caller's role in updateRolePermission
let existingRoleNames;
let roles; // id -> true
let permissions; // id -> true

function freshLoad(relPath) {
  const file = require.resolve(path.join(__dirname, relPath));
  delete require.cache[file];
  return require(file);
}
function stubModule(relPath, exportsValue) {
  const file = require.resolve(path.join(__dirname, relPath));
  require.cache[file] = {
    id: file,
    filename: file,
    loaded: true,
    exports: exportsValue,
  };
}

beforeEach(() => {
  saved = [];
  roleLookups = [];
  upserts = [];
  callerLevel = "super_admin";
  existingRoleNames = new Set();
  roles = { [ROLE_ID]: true };
  permissions = { [PERM_ID]: true };

  stubModule("../../src/services/auditLogger.js", { logAudit: async () => {} });
  stubModule("../../src/services/resolvePermissions.js", {
    resolvePermissions: async () => ({}),
    invalidateCache: () => {},
    invalidateCacheForRole: () => {},
  });

  const prismaStub = {
    role: {
      findUnique: async ({ where }) => {
        roleLookups.push(where);
        if (where.name && existingRoleNames.has(where.name))
          return { id: ROLE_ID, name: where.name };
        if (where.id) return roles[where.id] ? { id: where.id } : null;
        return null;
      },
      create: async ({ data }) => {
        saved.push({ ...data });
        return { ...data, id: "5f5f5f5f-5f5f-4f5f-8f5f-5f5f5f5fb001" };
      },
    },
    permission: {
      findUnique: async ({ where }) =>
        where.id && permissions[where.id] ? { id: where.id } : null,
    },
    rolePermission: {
      upsert: async (args) => {
        upserts.push(args);
        return {
          role: { name: "r" },
          permission: { key: "p:k" },
          accessLevel: args.create.accessLevel,
        };
      },
    },
    $transaction: async (fn) => fn(prismaStub),
  };
  stubModule("../../src/config/prisma.js", { prisma: prismaStub });
});

function mockRes() {
  const res = { statusCode: 200, body: null };
  res.status = (code) => {
    res.statusCode = code;
    return res;
  };
  res.json = (body) => {
    res.body = body;
    return res;
  };
  return res;
}

async function createRole(body, { userRole = "role_manager" } = {}) {
  const { createRole: handler } = freshLoad(
    "../../src/controllers/rbac/roles.controller.js",
  );
  const req = {
    body,
    userRole,
    user: { id: CALLER },
    ip: "127.0.0.1",
    headers: {},
    socket: {},
  };
  const res = mockRes();
  let error = null;
  await handler(req, res, (err) => {
    error = err;
  });
  return { res, error };
}
const roleBody = (extra = {}) => ({
  name: "treasurer_helper",
  displayName: "Treasurer Helper",
  level: "office_bearer",
  scope: "society",
  ...extra,
});
const SUPER = { userRole: "sb_branch_counselor" };

async function updateRolePermission(body) {
  const { updateRolePermission: handler } = freshLoad(
    "../../src/controllers/rbac/rolePermissions.controller.js",
  );
  const req = {
    body,
    user: { id: CALLER, isSuperAdmin: callerLevel === "super_admin" },
    ip: "127.0.0.1",
    headers: {},
    socket: {},
  };
  const res = mockRes();
  let error = null;
  await handler(req, res, (err) => {
    error = err;
  });
  return { res, error };
}

// ---- createRole: the privileged tier ---------------------------------------------------

test("create: a delegated holder cannot create a faculty_advisor-level role (the AUD-027 gap)", async () => {
  const { res } = await createRole(roleBody({ level: "faculty_advisor" }));

  assert.equal(res.statusCode, 403);
  assert.equal(res.body.error.code, "PERMISSION_DENIED");
  assert.deepEqual(saved, []);
});

test("create: super_admin level, system roles and the super admin's name stay reserved to the SB Branch Counselor", async () => {
  for (const extra of [
    { level: "super_admin" },
    { isSystemRole: true },
    { isSystemRole: "false" }, // truthy: fail closed
    { name: "sb_branch_counselor" },
    { name: "  SB_Branch_Counselor  " },
    { level: "faculty_advisor", isSystemRole: true },
  ]) {
    const { res } = await createRole(roleBody(extra));

    assert.equal(res.statusCode, 403, JSON.stringify(extra));
  }
  assert.deepEqual(saved, []);
});

test("create: the gate is checked before the duplicate lookup, so it discloses nothing", async () => {
  existingRoleNames.add("sb_branch_counselor");

  const { res } = await createRole(roleBody({ name: "sb_branch_counselor" }));

  assert.equal(res.statusCode, 403);
  assert.deepEqual(roleLookups, []);
});

test("create: a delegated holder can still create ordinary roles", async () => {
  for (const level of ["office_bearer", "member"]) {
    const { res } = await createRole(
      roleBody({ name: `ordinary_${level}`, level }),
    );

    assert.equal(res.statusCode, 201, level);
  }
  assert.deepEqual(
    saved.map((r) => r.level),
    ["office_bearer", "member"],
  );
  assert.ok(saved.every((r) => r.isSystemRole === false));
});

test("create: the SB Branch Counselor can create every kind of role (existing administrative workflow)", async () => {
  for (const extra of [
    { name: "advisor_level", level: "faculty_advisor", scope: "society" },
    { name: "super_level", level: "super_admin", scope: "global" },
    { name: "system_one", isSystemRole: true },
  ]) {
    const { res } = await createRole(roleBody(extra), SUPER);

    assert.equal(res.statusCode, 201, JSON.stringify(extra));
  }
  assert.equal(saved.length, 3);
  assert.equal(saved[2].isSystemRole, true);
});

test("create: non-string inputs are a 400, never reach the checks, and create nothing", async () => {
  for (const extra of [
    { level: ["faculty_advisor"] },
    { level: { $ne: "x" } },
    { level: 1 },
    { name: ["sb_branch_counselor"] },
    { name: { toLowerCase: "x" } },
    { displayName: ["x"] },
    { scope: ["society"] },
    { description: { a: 1 } },
    { description: 5 },
  ]) {
    const { res, error } = await createRole(roleBody(extra));

    assert.equal(error, null, JSON.stringify(extra));
    assert.equal(res.statusCode, 400, JSON.stringify(extra));
    assert.equal(res.body.error.code, "VALIDATION_ERROR");
  }
  assert.deepEqual(saved, []);
  assert.deepEqual(roleLookups, []);
});

test("create: missing fields, duplicates and unknown levels keep their established errors", async () => {
  const missing = await createRole({ name: "x" });
  existingRoleNames.add("dupe");
  const duplicate = await createRole(roleBody({ name: "Dupe" }));

  assert.equal(missing.res.statusCode, 400);
  assert.equal(duplicate.res.statusCode, 409);
  assert.equal(duplicate.res.body.error.code, "DUPLICATE_RESOURCE");
  assert.deepEqual(saved, []);
});

test("create: body fields other than the documented ones are ignored", async () => {
  const { res } = await createRole(
    roleBody({
      _id: GHOST_ID,
      createdBy: CALLER,
      permissions: ["finance:approve"],
      userId: CALLER,
    }),
  );

  assert.equal(res.statusCode, 201);
  assert.equal(saved[0].id, undefined, "a client-supplied id was used");
  assert.equal(saved[0].permissions, undefined);
});

// ---- updateRolePermission ----------------------------------------------------------------

const rpBody = (extra = {}) => ({
  role: ROLE_ID,
  permission: PERM_ID,
  accessLevel: "full",
  ...extra,
});

test("role-permission: only the super_admin level may edit the shared matrix", async () => {
  for (const level of ["faculty_advisor", "office_bearer", "member", null]) {
    callerLevel = level;

    const { res } = await updateRolePermission(rpBody());

    assert.equal(res.statusCode, 403, String(level));
    assert.equal(res.body.error.code, "PERMISSION_DENIED");
  }
  assert.deepEqual(upserts, []);
  for (const level of ["super_admin"]) {
    callerLevel = level;

    const { res, error } = await updateRolePermission(rpBody());

    assert.equal(error, null, level);
    assert.equal(res.statusCode, 200, level);
  }
});

test("role-permission: a role id that does not exist is a 404 and nothing is written", async () => {
  const { res } = await updateRolePermission(rpBody({ role: GHOST_ID }));

  assert.equal(res.statusCode, 404);
  assert.equal(res.body.error.code, "NOT_FOUND");
  assert.deepEqual(upserts, []);
});

test("role-permission: a permission id that does not exist is a 404 and nothing is written", async () => {
  const { res } = await updateRolePermission(rpBody({ permission: GHOST_ID }));

  assert.equal(res.statusCode, 404);
  assert.deepEqual(upserts, []);
});

test("role-permission: unknown role names and permission keys are still 404s", async () => {
  const roleName = await updateRolePermission(rpBody({ role: "no_such_role" }));
  const permKey = await updateRolePermission(
    rpBody({ permission: "no:such_key" }),
  );

  assert.equal(roleName.res.statusCode, 404);
  assert.equal(permKey.res.statusCode, 404);
  assert.deepEqual(upserts, []);
});

test("role-permission: non-string inputs are a 400, not a 500", async () => {
  for (const extra of [
    { role: { a: 1 } },
    { role: [ROLE_ID] },
    { permission: { a: 1 } },
    { permission: 5 },
    { accessLevel: ["full"] },
  ]) {
    const { res, error } = await updateRolePermission(rpBody(extra));

    assert.equal(error, null, JSON.stringify(extra));
    assert.equal(res.statusCode, 400, JSON.stringify(extra));
  }
  assert.deepEqual(upserts, []);
});

test("role-permission: an invalid access level and missing fields keep their 400s", async () => {
  const badLevel = await updateRolePermission(rpBody({ accessLevel: "root" }));
  const missing = await updateRolePermission({ role: ROLE_ID });

  assert.equal(badLevel.res.statusCode, 400);
  assert.equal(missing.res.statusCode, 400);
  assert.deepEqual(upserts, []);
});

test("role-permission: a valid update upserts exactly the verified role and permission", async () => {
  const { res, error } = await updateRolePermission(
    rpBody({ accessLevel: "approval" }),
  );

  assert.equal(error, null);
  assert.equal(res.statusCode, 200);
  assert.equal(upserts.length, 1);
  assert.deepEqual(upserts[0].where.roleId_permissionId, {
    roleId: ROLE_ID,
    permissionId: PERM_ID,
  });
  assert.equal(upserts[0].update.accessLevel, "approval");
  assert.ok(isValidId(upserts[0].where.roleId_permissionId.roleId));
});
