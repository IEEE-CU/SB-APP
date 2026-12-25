const { prisma } = require("../../config/prisma");
const { isValidId } = require("../../db/ids");
const { logAudit, logDenied } = require("../../services/auditLogger");
const { reauthorizeLiveSockets } = require("../../services/presenceService");
const { invalidateCacheForRole } = require("../../services/resolvePermissions");

// The matrix has always shown `role` and `permission` as the full records, not as ids.
const populated = ({ roleId, permissionId, ...row }) => row;

/**
 * GET /api/role-permissions
 * Get the full matrix, or filter by ?role= or ?module=.
 */
const getRolePermissions = async (req, res, next) => {
  try {
    // The matrix describes every position in every society: same audience as changing it.
    if (!req.user.isSuperAdmin) {
      await logDenied(
        req,
        "roles_access",
        "Permission matrix is super admin only",
      );
      return res.status(403).json({
        success: false,
        error: {
          code: "PERMISSION_DENIED",
          message: "Only Super Admin can view role permissions",
        },
      });
    }

    const { role: roleFilter, module: moduleFilter } = req.query;
    const filter = {};

    if (roleFilter) {
      if (typeof roleFilter !== "string") {
        return res.status(200).json({ success: true, data: [] });
      }
      if (isValidId(roleFilter)) {
        filter.roleId = roleFilter;
      } else {
        const roleDoc = await prisma.role.findUnique({
          where: { name: roleFilter.toLowerCase().trim() },
          select: { id: true },
        });
        if (roleDoc) {
          filter.roleId = roleDoc.id;
        } else {
          return res.status(200).json({ success: true, data: [] });
        }
      }
    }

    if (moduleFilter) {
      // A module name that is not one of the known modules matches nothing.
      if (typeof moduleFilter !== "string") {
        return res.status(200).json({ success: true, data: [] });
      }
      filter.permission = { module: moduleFilter.toLowerCase().trim() };
      const known = await prisma.permission.count({
        where: { module: moduleFilter.toLowerCase().trim() },
      });
      if (known === 0) {
        return res.status(200).json({ success: true, data: [] });
      }
    }

    const matrix = (
      await prisma.rolePermission.findMany({
        where: filter,
        include: { role: true, permission: true },
      })
    ).map(populated);

    return res.status(200).json({
      success: true,
      data: matrix,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * POST /api/role-permissions
 * Assign/update accessLevel for a role+permission pair (upsert).
 */
const updateRolePermission = async (req, res, next) => {
  try {
    const {
      role: roleInput,
      permission: permissionInput,
      accessLevel,
    } = req.body;

    if (!roleInput || !permissionInput || !accessLevel) {
      return res.status(400).json({
        success: false,
        error: {
          code: "VALIDATION_ERROR",
          message: "Missing required fields: role, permission, accessLevel",
        },
      });
    }

    // A role or permission is named by an id or a name/key string; anything else (an
    // object or array in the body) cannot be resolved and is a client error.
    if (
      typeof roleInput !== "string" ||
      typeof permissionInput !== "string" ||
      typeof accessLevel !== "string"
    ) {
      return res.status(400).json({
        success: false,
        error: {
          code: "VALIDATION_ERROR",
          message: "role, permission and accessLevel must be strings",
        },
      });
    }

    const validLevels = ["full", "limited_own_scope", "approval", "none"];
    if (!validLevels.includes(accessLevel)) {
      return res.status(400).json({
        success: false,
        error: {
          code: "VALIDATION_ERROR",
          message: `Invalid accessLevel. Must be one of: ${validLevels.join(", ")}`,
        },
      });
    }

    // The matrix is shared by every society, so only the super admin may change it.
    const isAuthorized = Boolean(req.user.isSuperAdmin);

    if (!isAuthorized) {
      return res.status(403).json({
        success: false,
        error: {
          code: "PERMISSION_DENIED",
          message: "Only Super Admin can assign or update role permissions",
        },
      });
    }

    // AUD-027: whether given as an id or as a name/key, the role and the permission
    // must exist before anything is written; an id that references nothing used to
    // be upserted as-is, leaving a dangling document and then a 500.
    let roleId;
    if (isValidId(roleInput)) {
      const roleDoc = await prisma.role.findUnique({
        where: { id: roleInput },
        select: { id: true },
      });
      if (!roleDoc) {
        return res.status(404).json({
          success: false,
          error: {
            code: "NOT_FOUND",
            message: `Role "${roleInput}" not found`,
          },
        });
      }
      roleId = roleDoc.id;
    } else {
      const roleDoc = await prisma.role.findUnique({
        where: { name: roleInput.toLowerCase().trim() },
        select: { id: true },
      });
      if (!roleDoc) {
        return res.status(404).json({
          success: false,
          error: {
            code: "NOT_FOUND",
            message: `Role "${roleInput}" not found`,
          },
        });
      }
      roleId = roleDoc.id;
    }

    let permissionId;
    if (isValidId(permissionInput)) {
      const permissionDoc = await prisma.permission.findUnique({
        where: { id: permissionInput },
        select: { id: true },
      });
      if (!permissionDoc) {
        return res.status(404).json({
          success: false,
          error: {
            code: "NOT_FOUND",
            message: `Permission "${permissionInput}" not found`,
          },
        });
      }
      permissionId = permissionDoc.id;
    } else {
      const permissionDoc = await prisma.permission.findUnique({
        where: { key: permissionInput.trim() },
        select: { id: true },
      });
      if (!permissionDoc) {
        return res.status(404).json({
          success: false,
          error: {
            code: "NOT_FOUND",
            message: `Permission key "${permissionInput}" not found`,
          },
        });
      }
      permissionId = permissionDoc.id;
    }

    const ipAddress =
      req.ip || req.headers["x-forwarded-for"] || req.socket.remoteAddress;

    // The matrix change and its audit row commit together or not at all. The cache and the
    // live sockets are refreshed only AFTER the commit, so nothing re-reads the old matrix
    // and caches it after the invalidation.
    const updated = await prisma.$transaction(async (tx) => {
      const row = populated(
        await tx.rolePermission.upsert({
          where: { roleId_permissionId: { roleId, permissionId } },
          create: { roleId, permissionId, accessLevel },
          update: { accessLevel },
          include: { role: true, permission: true },
        }),
      );
      await logAudit({
        tx,
        user: req.user.id,
        action: "role_permission_updated",
        module: "roles_access",
        route: "/api/role-permissions",
        method: "POST",
        result: "allowed",
        reason: `Successfully updated permission for role: ${row.role.name}, perm: ${row.permission.key} -> level: ${accessLevel}`,
        ipAddress,
        metadata: {
          role: row.role.name,
          permission: row.permission.key,
          accessLevel,
        },
      });
      return row;
    });

    await invalidateCacheForRole(roleId);

    // Live sockets keep the rooms they joined; re-check them now so a revoked permission
    // also stops real-time delivery before this request is answered (AUD-007).
    try {
      const io =
        req.app && typeof req.app.get === "function" ? req.app.get("io") : null;
      if (io) await reauthorizeLiveSockets(io);
    } catch (reauthError) {
      console.error(
        "Could not re-check live sockets after a permission change:",
        reauthError.message,
      );
    }

    return res.status(200).json({
      success: true,
      data: updated,
    });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  getRolePermissions,
  updateRolePermission,
};
