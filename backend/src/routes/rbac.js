const express = require("express");
const rateLimit = require("express-rate-limit");
const { accessCheckLimit } = require("../config/testOverrides");

const { authenticate } = require("../middleware/auth");
const { requirePermission, requireSuperAdmin } = require("../middleware/rbac");

const rolesController = require("../controllers/rbac/roles.controller");
const permissionsController = require("../controllers/rbac/permissions.controller");
const rolePermissionsController = require("../controllers/rbac/rolePermissions.controller");
const auditLogsController = require("../controllers/rbac/auditLogs.controller");
const accessCheckController = require("../controllers/rbac/accessCheck.controller");
const userRolesController = require("../controllers/rbac/userRoles.controller");
const appointmentsController = require("../controllers/rbac/appointments.controller");

const router = express.Router();

// Rate limiter for access check endpoint to prevent abuse
const accessCheckLimiter = rateLimit({
  windowMs: 1 * 60 * 1000, // 1 minute window
  // 100 per minute in every environment. Only the isolated test harness / CI test server
  // (which call enableTestRateLimits() in their own process) get more; an environment
  // variable can no longer relax it. Evaluated per request.
  limit: () => accessCheckLimit(),
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: {
      code: "TOO_MANY_REQUESTS",
      message: "Too many access check requests, please try again later.",
    },
  },
});

// Roles Endpoints
router.get(
  "/roles",
  authenticate,
  requirePermission("roles_access", "view"),
  rolesController.getRoles,
);

router.post(
  "/roles",
  authenticate,
  requirePermission("roles_access", "create"),
  rolesController.createRole,
);

// Permissions Endpoints
router.get("/permissions", authenticate, permissionsController.getPermissions);

router.post(
  "/permissions",
  authenticate,
  requireSuperAdmin,
  permissionsController.createPermission,
);

// Role-Permissions Matrix Endpoints
router.get(
  "/role-permissions",
  authenticate,
  rolePermissionsController.getRolePermissions,
);

router.post(
  "/role-permissions",
  authenticate,
  rolePermissionsController.updateRolePermission,
);

// User role assignment (super admin only)
router.get(
  "/user-roles",
  authenticate,
  requireSuperAdmin,
  userRolesController.listUserRoles,
);

router.put(
  "/user-roles/:userId",
  authenticate,
  requireSuperAdmin,
  userRolesController.assignUserRole,
);

// Units and officer appointments (each handler checks the caller's unit)
router.get("/me/units", authenticate, appointmentsController.myUnits);
router.get("/appointments", authenticate, appointmentsController.list);
router.post("/appointments", authenticate, appointmentsController.propose);
router.post(
  "/appointments/:id/approve",
  authenticate,
  appointmentsController.approve,
);
router.post("/appointments/:id/end", authenticate, appointmentsController.end);

// Resolved User Permissions Endpoint
router.get(
  "/user/permissions",
  authenticate,
  accessCheckController.getUserPermissions,
);

// Audit Logs Endpoint
router.get(
  "/audit-logs",
  authenticate,
  requirePermission("roles_access", "view"),
  auditLogsController.getAuditLogs,
);

// Programmatic Access Check Endpoint (rate limited)
router.post(
  "/access/check",
  authenticate,
  accessCheckLimiter,
  accessCheckController.checkAccess,
);

module.exports = router;
