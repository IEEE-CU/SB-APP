const { prisma } = require("../../config/prisma");
const { logAudit } = require("../../services/auditLogger");

/**
 * GET /api/permissions
 * List all permissions grouped by module.
 */
const getPermissions = async (req, res, next) => {
  try {
    // Sorted by name in JS: Postgres orders enum columns by declaration order, which is
    // not the alphabetical order this endpoint has always returned.
    const permissions = (await prisma.permission.findMany()).sort(
      (a, b) =>
        a.module.localeCompare(b.module) || a.action.localeCompare(b.action),
    );

    const grouped = {};
    permissions.forEach((perm) => {
      if (!grouped[perm.module]) {
        grouped[perm.module] = [];
      }
      grouped[perm.module].push(perm);
    });

    return res.status(200).json({
      success: true,
      data: grouped,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * POST /api/permissions
 * Create a new permission (Super Admin only).
 */
const createPermission = async (req, res, next) => {
  try {
    const { module: modName, action, description } = req.body;

    if (!modName || !action) {
      return res.status(400).json({
        success: false,
        error: {
          code: "VALIDATION_ERROR",
          message: "Missing required fields: module, action",
        },
      });
    }

    if (
      !["sb_branch_counselor", "local_advisory_committee"].includes(
        req.userRole,
      )
    ) {
      return res.status(403).json({
        success: false,
        error: {
          code: "PERMISSION_DENIED",
          message:
            "Only the SB Branch Counselor (Super Admin) can create permissions",
        },
      });
    }

    const key = `${modName}:${action}`;
    const duplicate = () =>
      res.status(409).json({
        success: false,
        error: {
          code: "DUPLICATE_RESOURCE",
          message: `Permission with key "${key}" already exists`,
        },
      });

    const existingPermission = await prisma.permission.findUnique({
      where: { key },
      select: { id: true },
    });
    if (existingPermission) return duplicate();

    const ipAddress =
      req.ip || req.headers["x-forwarded-for"] || req.socket.remoteAddress;

    // The permission and its audit row commit together or not at all.
    let newPermission;
    try {
      newPermission = await prisma.$transaction(async (tx) => {
        const created = await tx.permission.create({
          data: {
            module: modName,
            action,
            key,
            description: description ? description.trim() : "",
          },
        });
        await logAudit({
          tx,
          user: req.user.id,
          action: "permission_created",
          module: "roles_access",
          route: "/api/permissions",
          method: "POST",
          result: "allowed",
          reason: `Successfully created permission: ${key}`,
          ipAddress,
          metadata: { permissionKey: key },
        });
        return created;
      });
    } catch (error) {
      if (error.code === "P2002") return duplicate();
      throw error;
    }

    return res.status(201).json({
      success: true,
      data: newPermission,
    });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  getPermissions,
  createPermission,
};
