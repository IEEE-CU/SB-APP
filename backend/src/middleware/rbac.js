const { resolvePermissions } = require("../services/resolvePermissions");
const { logAudit } = require("../services/auditLogger");
const { NO_SOCIETY } = require("../utils/societyScope");

// Access levels (RolePermission.accessLevel) that grant the permission key
// being checked. "none" and anything unrecognized do not grant access.
const GRANTING_LEVELS = new Set(["full", "limited_own_scope", "approval"]);

/**
 * True only for a recognized level that grants access. Fails closed for
 * "none", missing values and any unknown or malformed value.
 *
 * @param {*} level - A resolved access level
 * @returns {boolean}
 */
const isGrantingLevel = (level) =>
  typeof level === "string" && GRANTING_LEVELS.has(level);

/**
 * Middleware to require a specific permission for a module and action.
 * Enforces data-driven permission checks and logs the attempt.
 *
 * @param {string} module - The module name (e.g., 'finance', 'events')
 * @param {string} action - The action (e.g., 'view', 'create')
 */
const requirePermission = (module, action) => {
  return async (req, res, next) => {
    try {
      if (!req.user) {
        return res.status(401).json({
          success: false,
          error: {
            code: "UNAUTHENTICATED",
            message: "User is not authenticated",
          },
        });
      }

      const userId = req.user.id;
      const resolved = await resolvePermissions(userId);
      const permKey = `${module}:${action}`;
      const accessLevel = resolved.permissions[permKey];

      const ipAddress =
        req.ip || req.headers["x-forwarded-for"] || req.socket.remoteAddress;
      const route = req.originalUrl || req.baseUrl + req.path;

      // Check if permission is granted: only a recognized granting level
      // passes. 'none', a missing key and unknown/malformed values are denied.
      if (!isGrantingLevel(accessLevel)) {
        // Log access denied
        await logAudit({
          user: userId,
          action: "access_check",
          module,
          route,
          method: req.method,
          result: "denied",
          reason: `Insufficient permission for key ${permKey}. Assigned level: ${typeof accessLevel === "string" && accessLevel ? accessLevel.slice(0, 40) : "none"}`,
          ipAddress,
        });

        return res.status(403).json({
          success: false,
          error: {
            code: "PERMISSION_DENIED",
            message: "You do not have permission to perform this action",
          },
        });
      }

      // If scope is 'society' and user has no society assigned (for a society-scoped role), deny access
      if (
        resolved.scope.type === "society" &&
        !resolved.scope.societyId &&
        resolved.role !== "sb_branch_counselor"
      ) {
        await logAudit({
          user: userId,
          action: "access_check",
          module,
          route,
          method: req.method,
          result: "denied",
          reason: `Role requires a society scope, but no society was assigned to user.`,
          ipAddress,
        });

        return res.status(403).json({
          success: false,
          error: {
            code: "PERMISSION_DENIED",
            message: "Access denied: No society scope assigned to your role",
          },
        });
      }

      // Attach accessLevel and scope metadata to the request object for downstream use
      req.accessLevel = accessLevel;
      req.userRole = resolved.role;
      req.userScope = resolved.scope;

      // Allowed changes are logged. Allowed reads are not: they bury everything else.
      if (req.method !== "GET" && req.method !== "HEAD") {
        await logAudit({
          user: userId,
          action: "access_check",
          module,
          route,
          method: req.method,
          result: "allowed",
          reason: `Access granted for key ${permKey} with level ${accessLevel}`,
          ipAddress,
        });
      }

      next();
    } catch (error) {
      next(error);
    }
  };
};

/**
 * Middleware for coarse-grained checks based on role names.
 *
 * @param {...string} roleNames - Permitted role names
 */
const requireRole = (...roleNames) => {
  return async (req, res, next) => {
    try {
      if (!req.user) {
        return res.status(401).json({
          success: false,
          error: {
            code: "UNAUTHENTICATED",
            message: "User is not authenticated",
          },
        });
      }

      const resolved = await resolvePermissions(req.user.id);
      const ipAddress =
        req.ip || req.headers["x-forwarded-for"] || req.socket.remoteAddress;
      const route = req.originalUrl || req.baseUrl + req.path;

      if (!roleNames.includes(resolved.role)) {
        await logAudit({
          user: req.user.id,
          action: "role_check",
          module: "roles_access",
          route,
          method: req.method,
          result: "denied",
          reason: `Required roles: [${roleNames.join(", ")}]. User had role: ${resolved.role}`,
          ipAddress,
        });

        return res.status(403).json({
          success: false,
          error: {
            code: "PERMISSION_DENIED",
            message: "Access denied: Insufficient role privileges",
          },
        });
      }

      // Attach resolved information
      req.userRole = resolved.role;
      req.userScope = resolved.scope;

      await logAudit({
        user: req.user.id,
        action: "role_check",
        module: "roles_access",
        route,
        method: req.method,
        result: "allowed",
        reason: `Role verified: ${resolved.role}`,
        ipAddress,
      });

      next();
    } catch (error) {
      next(error);
    }
  };
};

/**
 * Shortcut middleware to require Super Admin (SB Branch Counselor) role.
 */
const requireSuperAdmin = async (req, res, next) => {
  return requireRole("sb_branch_counselor", "local_advisory_committee")(
    req,
    res,
    next,
  );
};

/**
 * Middleware helper that automatically injects a scope filter into `req.scopeFilter`
 * based on the user's role scope.
 *
 * @param {string} fieldName - The database field name for society filtering (default: 'society')
 */
const attachScope = (fieldName = "society") => {
  return async (req, res, next) => {
    try {
      if (!req.user) {
        return res.status(401).json({
          error: { code: "UNAUTHORIZED", message: "User is not authenticated" },
        });
      }

      const userScope =
        req.userScope || (await resolvePermissions(req.user.id)).scope;
      const userRole =
        req.userRole || (await resolvePermissions(req.user.id)).role;

      if (
        userRole === "sb_branch_counselor" ||
        userScope.type === "global" ||
        // Branch officers read every unit but change only their own.
        (userScope.type === "student_branch" &&
          !["POST", "PUT", "PATCH", "DELETE"].includes(req.method))
      ) {
        req.scopeFilter = {};
      } else if (userScope.type !== "none" && userScope.societyId) {
        // A role whose scope is "none" never reaches a unit's data, even when
        // the appointment names one.
        req.scopeFilter = { [fieldName]: userScope.societyId };
      } else {
        req.scopeFilter = { [fieldName]: NO_SOCIETY };
      }

      next();
    } catch (error) {
      next(error);
    }
  };
};

/**
 * Checks whether a given societyId is permitted under the scope previously
 * computed by `attachScope` (available as `req.scopeFilter`). An empty
 * scopeFilter means the caller's role has global/unrestricted access
 * (e.g. sb_branch_counselor). Use this to authorize access to a specific
 * resource once its owning societyId is known (from a query/body param
 * for list/create, or from the fetched resource itself for detail/edit/
 * delete), rather than trusting a client-supplied societyId directly.
 *
 * @param {import('express').Request} req - Request already processed by attachScope
 * @param {string} societyId - The resource's societyId
 * @returns {boolean}
 */
const isSocietyInScope = (req, societyId) => {
  if (!societyId) return false;
  const filter = req.scopeFilter;
  if (!filter) return false;
  const keys = Object.keys(filter);
  if (keys.length === 0) return true;
  const scopedValue = filter[keys[0]];
  if (!scopedValue) return false;
  return societyId.toString() === scopedValue.toString();
};

/**
 * Middleware for direct audit logging of specific route activities.
 *
 * @param {string} action - The action description
 * @param {string} module - The module name
 */
const auditLogger = (action, module) => {
  return async (req, res, next) => {
    try {
      next();

      const userId = req.user ? req.user.id : null;
      const ipAddress =
        req.ip || req.headers["x-forwarded-for"] || req.socket.remoteAddress;
      const route = req.originalUrl || req.baseUrl + req.path;
      const result = res.statusCode >= 400 ? "denied" : "allowed";
      const reason =
        res.statusCode >= 400
          ? `HTTP status ${res.statusCode}`
          : "route_accessed";

      logAudit({
        user: userId,
        action,
        module,
        route,
        method: req.method,
        result,
        reason,
        ipAddress,
      });
    } catch (error) {
      console.error("Audit logger middleware error:", error);
    }
  };
};

module.exports = {
  requirePermission,
  isGrantingLevel,
  requireRole,
  requireSuperAdmin,
  attachScope,
  isSocietyInScope,
  auditLogger,
};
