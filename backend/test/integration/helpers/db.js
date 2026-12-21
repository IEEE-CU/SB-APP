"use strict";

/**
 * Small seeding helpers shared by integration tests. They take the Prisma
 * client handed out by withDatabase(target, (prisma) => ...), which connects
 * straight to the harness's disposable database (no write rules, no app code).
 */

/** The permission with this "module:action" key, created when missing. */
async function ensurePermission(prisma, key, description) {
  const [module, action] = key.split(":");
  return prisma.permission.upsert({
    where: { key },
    update: {},
    create: {
      key,
      module,
      action,
      description:
        description || `Allows ${action} actions in ${module} module`,
    },
  });
}

/** Grants (or re-levels) a permission on an existing role. Returns the permission. */
async function grant(prisma, roleName, key, accessLevel = "limited_own_scope") {
  const role = await prisma.role.findUnique({ where: { name: roleName } });
  if (!role) throw new Error(`grant: no role named ${roleName}`);
  const permission = await ensurePermission(prisma, key);
  await prisma.rolePermission.upsert({
    where: {
      roleId_permissionId: { roleId: role.id, permissionId: permission.id },
    },
    update: { accessLevel },
    create: { roleId: role.id, permissionId: permission.id, accessLevel },
  });
  return permission;
}

module.exports = { ensurePermission, grant };
