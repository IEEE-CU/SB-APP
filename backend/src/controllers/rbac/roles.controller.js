const { prisma } = require("../../config/prisma");
const { logAudit } = require("../../services/auditLogger");

/**
 * GET /api/roles
 * List all roles with pagination and filtering by level/scope.
 */
const getRoles = async (req, res, next) => {
  try {
    const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
    const limit = Math.max(parseInt(req.query.limit, 10) || 10, 1);
    const skip = (page - 1) * limit;

    const filter = {};
    if (req.query.level) {
      filter.level = req.query.level;
    }
    if (req.query.scope) {
      filter.scope = req.query.scope;
    }

    const [roles, total] = await Promise.all([
      prisma.role.findMany({
        where: filter,
        orderBy: { createdAt: "desc" },
        skip,
        take: limit,
      }),
      prisma.role.count({ where: filter }),
    ]);

    return res.status(200).json({
      success: true,
      data: roles,
      meta: {
        page,
        limit,
        totalItems: total,
        totalPages: Math.ceil(total / limit),
      },
    });
  } catch (error) {
    next(error);
  }
};

/**
 * POST /api/roles
 * Create a new custom role.
 */
const createRole = async (req, res, next) => {
  try {
    const { name, displayName, level, scope, description, isSystemRole } =
      req.body;

    if (!name || !displayName || !level || !scope) {
      return res.status(400).json({
        success: false,
        error: {
          code: "VALIDATION_ERROR",
          message: "Missing required fields: name, displayName, level, scope",
        },
      });
    }

    // Free text that is compared and trimmed below must be text (a client could
    // otherwise send an array or object to slip past the checks).
    if (
      typeof name !== "string" ||
      typeof displayName !== "string" ||
      typeof level !== "string" ||
      typeof scope !== "string" ||
      (description !== undefined &&
        description !== null &&
        typeof description !== "string")
    ) {
      return res.status(400).json({
        success: false,
        error: {
          code: "VALIDATION_ERROR",
          message:
            "name, displayName, level, scope and description must be strings",
        },
      });
    }

    const normalizedName = name.toLowerCase().trim();

    // AUD-027: the privileged tier is reserved to the SB Branch Counselor. Anyone who
    // holds roles_access:create may create ordinary roles, but not:
    //   - a system role,
    //   - a role at the super_admin or faculty_advisor level - the two levels the
    //     rest of the RBAC code treats as privileged (they may view other users'
    //     permissions, read the audit log and edit the role-permission matrix), or
    //   - a role named like the super admin (the resolver and requireSuperAdmin
    //     recognise that name).
    // This check runs before the duplicate-name lookup so it reveals nothing.
    const isSuperAdmin = [
      "sb_branch_counselor",
      "local_advisory_committee",
    ].includes(req.userRole);
    const touchesPrivilegedTier =
      isSystemRole ||
      level === "super_admin" ||
      level === "faculty_advisor" ||
      ["sb_branch_counselor", "local_advisory_committee"].includes(
        normalizedName,
      );

    if (touchesPrivilegedTier && !isSuperAdmin) {
      return res.status(403).json({
        success: false,
        error: {
          code: "PERMISSION_DENIED",
          message:
            "Only the SB Branch Counselor (Super Admin) can create system roles, super_admin or faculty_advisor level roles",
        },
      });
    }

    const duplicate = () =>
      res.status(409).json({
        success: false,
        error: {
          code: "DUPLICATE_RESOURCE",
          message: `Role with name "${name}" already exists`,
        },
      });

    const existingRole = await prisma.role.findUnique({
      where: { name: normalizedName },
      select: { id: true },
    });
    if (existingRole) return duplicate();

    const ipAddress =
      req.ip || req.headers["x-forwarded-for"] || req.socket.remoteAddress;

    // The role and its audit row commit together or not at all.
    let newRole;
    try {
      newRole = await prisma.$transaction(async (tx) => {
        const created = await tx.role.create({
          data: {
            name: normalizedName,
            displayName: displayName.trim(),
            level,
            scope,
            description: description ? description.trim() : "",
            isSystemRole: !!isSystemRole,
          },
        });
        await logAudit({
          tx,
          user: req.user.id,
          action: "role_created",
          module: "roles_access",
          route: "/api/roles",
          method: "POST",
          result: "allowed",
          reason: `Successfully created role: ${normalizedName}`,
          ipAddress,
          metadata: { roleName: normalizedName, level, scope },
        });
        return created;
      });
    } catch (error) {
      // Two requests racing past the lookup above: the unique index decides.
      if (error.code === "P2002") return duplicate();
      throw error;
    }

    return res.status(201).json({
      success: true,
      data: newRole,
    });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  getRoles,
  createRole,
};
