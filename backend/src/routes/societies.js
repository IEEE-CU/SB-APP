const express = require("express");
const {
  authenticate,
  adminOnly,
  societyAccessByParam,
} = require("../middleware/auth");
const { requirePermission } = require("../middleware/rbac");
const societies = require("../services/societyManagement");
const { respondOrNext } = require("../services/serviceError");
const handover = require("../services/handover");
const { deliver } = require("../services/notifications");
const { invalidateCache } = require("../services/resolvePermissions");
const { reauthorizeAfterAccessChange } = require("../services/presenceService");

// Every society-guarded route in this router declares the target society as
// `:id`. The shared `societyAccess` guard only reads `:societyId` and falls
// back to the caller's own society, which let any office bearer act on any
// society (AUD-018), so authorize against `:id` explicitly.
const societyAccess = societyAccessByParam("id");

const router = express.Router();

// All routes require authentication
router.use(authenticate);

/**
 * D-23: administrators pass; everyone else needs the existing RBAC permission. Used after the
 * society-scope guard, which has already limited a non-administrator to their own society.
 */
function adminOrPermission(module, action) {
  const permission = requirePermission(module, action);
  return (req, res, next) =>
    req.user && req.user.isSuperAdmin ? next() : permission(req, res, next);
}

/**
 * Runs a service call and answers `{ success: true, data }` (plus anything in `extra`).
 * Rule violations from the service become their own status and message; anything
 * else goes to the error handler.
 */
const handle =
  (call, { status = 200, message } = {}) =>
  async (req, res, next) => {
    try {
      const data = await call(req);
      const body = { success: true };
      if (message) body.message = message;
      else body.data = data;
      return res.status(status).json(body);
    } catch (error) {
      return respondOrNext(res, next, error);
    }
  };

/**
 * @route   GET /api/societies
 * @desc    Get all societies with calculated balances
 * @access  All authenticated users (member rosters and office-bearer phone
 *          numbers only for the caller's own society and administrators)
 */
router.get("/", async (req, res, next) => {
  try {
    const { data, meta } = await societies.listSocieties(req.user, req.query);
    res.json({ success: true, count: data.length, data, meta });
  } catch (error) {
    respondOrNext(res, next, error);
  }
});

/**
 * @route   GET /api/societies/:id
 * @desc    Get society by ID
 * @access  All authenticated users
 */
router.get(
  "/:id",
  handle((req) => societies.getSociety(req.user, req.params.id)),
);

/**
 * @route   PATCH /api/societies/:id/budget
 * @desc    Update society budget
 * @access  Admin only
 */
router.patch(
  "/:id/budget",
  adminOnly,
  handle((req) => societies.updateBudget(req.params.id, req.body)),
);

/**
 * @route   PATCH /api/societies/:id/logo
 * @desc    Update society logo URL
 * @access  Admin or Own Office Bearer
 */
router.patch(
  "/:id/logo",
  societyAccess,
  adminOrPermission("settings", "edit"),
  handle((req) => societies.updateLogo(req.params.id, req.body)),
);

/**
 * @route   PATCH /api/societies/:id/signature
 * @desc    Update advisor signature URL
 * @access  Admin or Own Office Bearer
 */
router.patch(
  "/:id/signature",
  societyAccess,
  adminOrPermission("settings", "edit"),
  handle((req) => societies.updateSignature(req.params.id, req.body)),
);

// ============== OFFICE BEARERS ==============

/**
 * @route   GET /api/societies/:id/office-bearers
 * @desc    Get office bearers for a society
 * @access  All authenticated users
 */
router.get(
  "/:id/office-bearers",
  handle((req) => societies.getOfficeBearers(req.user, req.params.id)),
);

/**
 * @route   POST /api/societies/:id/office-bearers
 * @desc    Add office bearer to society
 * @access  Admin or Own Office Bearer
 */
router.post(
  "/:id/office-bearers",
  societyAccess,
  adminOrPermission("members", "create"),
  handle((req) => societies.addOfficeBearer(req.params.id, req.body), {
    status: 201,
  }),
);

/**
 * @route   PUT /api/societies/:id/office-bearers/:obId
 * @desc    Update office bearer
 * @access  Admin or Own Office Bearer
 */
router.put(
  "/:id/office-bearers/:obId",
  societyAccess,
  adminOrPermission("members", "edit"),
  handle((req) =>
    societies.updateOfficeBearer(req.params.id, req.params.obId, req.body),
  ),
);

/**
 * @route   DELETE /api/societies/:id/office-bearers/:obId
 * @desc    Delete office bearer
 * @access  Admin or Own Office Bearer
 */
router.delete(
  "/:id/office-bearers/:obId",
  societyAccess,
  adminOrPermission("members", "delete"),
  handle(
    (req) => societies.removeOfficeBearer(req.params.id, req.params.obId),
    {
      message: "Office bearer removed",
    },
  ),
);

// ============== MEMBERS ==============

/**
 * @route   GET /api/societies/:id/members
 * @desc    Get members for a society
 * @access  All authenticated users
 */
router.get(
  "/:id/members",
  handle((req) => societies.getMembers(req.user, req.params.id)),
);

/**
 * @route   POST /api/societies/:id/members
 * @desc    Add member to society
 * @access  Admin or Own Office Bearer
 */
router.post(
  "/:id/members",
  societyAccess,
  adminOrPermission("members", "create"),
  handle((req) => societies.addMember(req.params.id, req.body), {
    status: 201,
  }),
);

/**
 * @route   DELETE /api/societies/:id/members/:memberId
 * @desc    Remove member from society
 * @access  Admin or Own Office Bearer
 */
router.delete(
  "/:id/members/:memberId",
  societyAccess,
  adminOrPermission("members", "delete"),
  handle((req) => societies.removeMember(req.params.id, req.params.memberId), {
    message: "Member removed",
  }),
);

/**
 * @route   PUT /api/societies/:id/office-bearers
 * @desc    Replace all office bearers (bulk update)
 * @access  Admin or Own Office Bearer
 */
router.put(
  "/:id/office-bearers",
  societyAccess,
  adminOrPermission("members", "edit"),
  handle((req) => societies.replaceOfficeBearers(req.params.id, req.body)),
);

/**
 * @route   PUT /api/societies/:id/members
 * @desc    Replace all members (bulk update)
 * @access  Admin or Own Office Bearer
 */
router.put(
  "/:id/members",
  societyAccess,
  adminOrPermission("members", "edit"),
  handle((req) => societies.replaceMembers(req.params.id, req.body)),
);

/**
 * @route   POST /api/societies
 * @desc    Create a new society
 * @access  Admin Only
 */
router.post(
  "/",
  adminOnly,
  handle((req) => societies.createSociety(req.body), { status: 201 }),
);

/**
 * @route   PATCH /api/societies/:id/retire
 * @desc    Soft-retire a society (sets isActive = false, never deletes records)
 * @access  Admin Only
 */
router.patch(
  "/:id/retire",
  adminOnly,
  handle((req) => societies.retireSociety(req.params.id)),
);

/**
 * @route   PATCH /api/societies/:id/restore
 * @desc    Restore a retired society (sets isActive = true)
 * @access  Admin Only
 */
router.patch(
  "/:id/restore",
  adminOnly,
  handle((req) => societies.restoreSociety(req.params.id)),
);

/**
 * @route   PATCH /api/societies/:id
 * @desc    Update society name/description/type (budget: administrators only)
 * @access  Society scope (admin, or a user of this society) AND the existing
 *          RBAC permission settings:edit, which the permission matrix grants to
 *          sb_branch_counselor, society_faculty_advisor, society_chair and
 *          sb_chair. Budget stays administrator-only (PATCH /:id/budget).
 */
router.patch(
  "/:id",
  societyAccess,
  requirePermission("settings", "edit"),
  handle((req) => societies.patchSociety(req.user, req.params.id, req.body)),
);

// ============== TERMS ==============

/**
 * @route   GET /api/societies/:id/terms
 * @desc    Get all academic terms for a society
 * @access  Administrators and users of that society. Budget fields additionally need
 *          finance:view; chair/treasurer e-mails are administrator-only.
 */
router.get(
  "/:id/terms",
  handle((req) => societies.listTerms(req.user, req.params.id)),
);

/**
 * @route   POST /api/societies/:id/terms
 * @desc    Create/Open a new academic term for a society
 * @access  Admin only
 */
router.post(
  "/:id/terms",
  adminOnly,
  handle((req) => societies.createTerm(req.user, req.params.id, req.body), {
    status: 201,
  }),
);

/**
 * @route   PATCH /api/societies/:id/terms/:termId/handover
 * @desc    Update term handover checklist and status
 * @access  Society scope (admin, or a user of this society) AND, for non-administrators, the
 *          existing RBAC permission settings:edit - the same rule as PATCH /societies/:id.
 *          The term is looked up within the society in the URL, so a term id cannot cross
 *          societies.
 */
router.patch(
  "/:id/terms/:termId/handover",
  societyAccess,
  adminOrPermission("settings", "edit"),
  handle((req) =>
    societies.updateTermHandover(
      req.user,
      req.params.id,
      req.params.termId,
      req.body,
    ),
  ),
);

/**
 * @route   GET /api/societies/:id/handover
 * @desc    What a handover would change: officers, their open tasks, who can be appointed
 * @access  The unit's faculty advisor or the super admin
 */
router.get(
  "/:id/handover",
  handle((req) => handover.preview(req.user, req.params.id)),
);

/**
 * @route   POST /api/societies/:id/handover
 * @desc    End the outgoing officers, appoint the incoming ones, move open tasks, open the term
 * @access  The unit's faculty advisor or the super admin
 */
router.post(
  "/:id/handover",
  handle(async (req) => {
    const { summary, affected, notifications } = await handover.handOver(
      req.user,
      req.params.id,
      req.body,
      { route: req.originalUrl, method: req.method, ip: req.ip },
    );
    // Only after the commit: access changes take effect at once.
    affected.forEach(invalidateCache);
    deliver(req.app?.get("io"), notifications);
    await reauthorizeAfterAccessChange(req);
    return summary;
  }),
);

module.exports = router;
