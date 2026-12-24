const { resolvePermissions } = require("../../services/resolvePermissions");
const { logAudit } = require("../../services/auditLogger");
const { isGrantingLevel } = require("../../middleware/rbac");
const { selectAppointment } = require("../../services/appointments");
const { prisma } = require("../../config/prisma");
const { isValidId } = require("../../db/ids");

const PERMISSION_DENIED_BODY = {
  success: false,
  error: {
    code: "PERMISSION_DENIED",
    message:
      "Only Super Admin and Faculty Advisors can view other users' permissions",
  },
};

/**
 * Inspecting another user's permissions is limited to active appointments at
 * super_admin and faculty_advisor levels.
 */
async function canInspectOtherUsers(callerId) {
  const { chosen } = await selectAppointment(callerId);
  const level = chosen?.role?.level;
  return level === "super_admin" || level === "faculty_advisor";
}

/**
 * GET /api/user/permissions
 * Return the resolved, effective permission set for the logged-in user
 */
const getUserPermissions = async (req, res, next) => {
  try {
    let targetUserId = req.user.id;
    const { userId } = req.query;

    if (userId) {
      if (!(await canInspectOtherUsers(req.user.id))) {
        return res.status(403).json(PERMISSION_DENIED_BODY);
      }
      // A malformed id is a client error, not "a user with no permissions".
      if (!isValidId(userId)) {
        return res
          .status(400)
          .json({ success: false, message: "Invalid ID format." });
      }
      targetUserId = userId.toLowerCase();
    }

    const resolved = await resolvePermissions(targetUserId);

    const mapAccessLevel = (lvl) => {
      if (lvl === "full") return "superadmin";
      if (lvl === "limited_own_scope") return "admin";
      if (lvl === "approval") return "write";
      return lvl || "none";
    };

    // One entry per module (its highest level), then one per action so the client
    // can offer only what the server will accept.
    const entries = Object.entries(resolved.permissions);
    const permissionsArray = [
      ...entries
        .filter(([key]) => !key.includes(":"))
        .map(([key, level]) => ({
          module: key,
          accessLevel: mapAccessLevel(level),
        })),
      ...entries
        .filter(([key]) => key.includes(":"))
        .map(([key, level]) => {
          const [module, action] = key.split(":");
          return {
            module,
            action,
            accessLevel: isGrantingLevel(level)
              ? mapAccessLevel(level)
              : "none",
          };
        }),
    ];

    return res.status(200).json({
      success: true,
      data: {
        role: resolved.role,
        scope: resolved.scope,
        permissions: permissionsArray,
      },
    });
  } catch (error) {
    next(error);
  }
};

/**
 * POST /api/access/check
 * Programmatic access check.
 */
const checkAccess = async (req, res, next) => {
  try {
    const {
      userId,
      module: targetModule,
      action: targetAction,
    } = req.body || {};

    if (!userId || !targetModule || !targetAction) {
      return res.status(400).json({
        success: false,
        error: {
          code: "VALIDATION_ERROR",
          message: "Missing required fields: userId, module, action",
        },
      });
    }

    if (typeof userId !== "string" || !isValidId(userId)) {
      return res.status(400).json({
        success: false,
        error: {
          code: "VALIDATION_ERROR",
          message: "userId must be a valid user id",
        },
      });
    }

    // Normalised so a differently-cased id cannot be told apart from the same id.
    const targetUserId = userId.toLowerCase();
    const callerId = String(req.user.id).toLowerCase();

    if (targetUserId !== callerId) {
      // Checked before any target lookup so an unprivileged caller learns
      // nothing about whether the target exists.
      if (!(await canInspectOtherUsers(req.user.id))) {
        return res.status(403).json(PERMISSION_DENIED_BODY);
      }
      const target = await prisma.user.findUnique({
        where: { id: targetUserId },
        select: { id: true },
      });
      if (!target) {
        return res.status(404).json({
          success: false,
          error: { code: "NOT_FOUND", message: "User not found" },
        });
      }
    }

    const resolved = await resolvePermissions(targetUserId);
    const permKey = `${targetModule}:${targetAction}`;
    // Same rule as requirePermission: only a recognized granting level counts.
    const resolvedLevel = resolved.permissions[permKey];
    const accessLevel = isGrantingLevel(resolvedLevel) ? resolvedLevel : "none";
    const allowed = accessLevel !== "none";

    let reason = allowed
      ? `Permission key ${permKey} granted with level: ${accessLevel}`
      : `Insufficient permission for key ${permKey}. Assigned level: none`;

    if (
      allowed &&
      resolved.scope.type === "society" &&
      !resolved.scope.societyId &&
      resolved.role !== "sb_branch_counselor"
    ) {
      return res.status(200).json({
        success: true,
        data: {
          allowed: false,
          accessLevel: "none",
          reason:
            "Role requires a society scope, but no society was assigned to user.",
        },
      });
    }

    const ipAddress =
      req.ip || req.headers["x-forwarded-for"] || req.socket.remoteAddress;
    const route = req.originalUrl || "/api/access/check";

    await logAudit({
      user: req.user.id,
      action: "access_check",
      module: targetModule,
      route,
      method: req.method,
      result: allowed ? "allowed" : "denied",
      reason,
      ipAddress,
      metadata: { requestedAction: targetAction, targetUserId },
    });

    return res.status(200).json({
      success: true,
      data: {
        allowed,
        accessLevel,
        reason,
      },
    });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  getUserPermissions,
  checkAccess,
};
