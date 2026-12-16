const mongoose = require("mongoose");
const Appointment = require("../../models/Appointment");
const User = require("../../models/User");
const Role = require("../../models/Role");
const Society = require("../../models/Society");
const {
  resolvePermissions,
  invalidateCache,
} = require("../../services/resolvePermissions");
const { isGrantingLevel } = require("../../middleware/rbac");
const {
  appointmentsOf,
  isActive,
  isSuper,
  isBranchWide,
  unitOf,
  adoptUserRole,
} = require("../../services/appointments");
const { logAudit } = require("../../services/auditLogger");
const { roleKey } = require("../../utils/roleKey");

const fail = (res, status, code, message) =>
  res.status(status).json({ success: false, error: { code, message } });

// Positions a unit may report itself; everything else is the super admin's.
const UNIT_POSITION = /^society_(?!faculty_advisor)/;

const view = (a) => ({
  id: String(a._id),
  user: a.user?.name
    ? { id: String(a.user._id), name: a.user.name, email: a.user.email }
    : String(a.user),
  role: a.role?.name,
  roleKey: roleKey(a.role?.name, a.society?.shortName),
  societyId: unitOf(a) || null,
  societyName: a.society?.name || null,
  termStart: a.termStart,
  termEnd: a.termEnd,
  status: a.status,
});

const audit = (req, reason) =>
  logAudit({
    user: req.user._id,
    action: "appointment",
    module: "members",
    route: req.originalUrl,
    method: req.method,
    result: "allowed",
    reason,
    ipAddress: req.ip,
  });

/** GET /me/units - the units this account may work in. */
const myUnits = async (req, res, next) => {
  try {
    const all = await appointmentsOf(req.user._id);
    let units = all
      .filter((a) => isActive(a))
      .map((a) => ({
        societyId: unitOf(a) || null,
        name: a.society?.name || "Student Branch",
        shortName: a.society?.shortName || "SB",
        role: a.role.name,
        roleKey: roleKey(a.role.name, a.society?.shortName),
      }));
    let seesAll = all.some((a) => isActive(a) && isBranchWide(a));

    if (all.length === 0) {
      const resolved = await resolvePermissions(req.user._id);
      seesAll =
        req.user.role === "ADMIN" ||
        ["global", "student_branch"].includes(resolved.scope.type);
      const society = resolved.scope.societyId
        ? await Society.findById(resolved.scope.societyId).select(
            "name shortName",
          )
        : null;
      if (resolved.role !== "guest") {
        units = [
          {
            societyId: resolved.scope.societyId,
            name: society?.name || "Student Branch",
            shortName: society?.shortName || "SB",
            role: resolved.role,
            roleKey: roleKey(resolved.role, society?.shortName),
          },
        ];
      }
    }
    res.json({ success: true, data: { seesAll, units } });
  } catch (error) {
    next(error);
  }
};

/** What the caller may do about appointments in `societyId`. */
const rights = async (req, societyId) => {
  const resolved = await resolvePermissions(req.user._id);
  const isSuperAdmin = req.user.role === "ADMIN";
  const ownUnit =
    Boolean(societyId) && resolved.scope.societyId === String(societyId);
  return {
    isSuperAdmin,
    canView:
      isSuperAdmin ||
      (ownUnit && isGrantingLevel(resolved.permissions["members:view"])),
    canPropose:
      isSuperAdmin ||
      (ownUnit && isGrantingLevel(resolved.permissions["members:create"])),
    canApprove:
      isSuperAdmin || (ownUnit && resolved.role === "society_faculty_advisor"),
  };
};

/** GET /appointments?societyId= */
const list = async (req, res, next) => {
  try {
    const { societyId } = req.query;
    if (societyId && !mongoose.isValidObjectId(societyId))
      return fail(res, 400, "VALIDATION_ERROR", "societyId is not valid");
    const { canView } = await rights(req, societyId);
    if (!canView)
      return fail(
        res,
        403,
        "PERMISSION_DENIED",
        "You cannot view this unit's officers",
      );
    const rows = await Appointment.find(societyId ? { society: societyId } : {})
      .populate("user", "name email")
      .populate("role")
      .populate("society")
      .sort({ createdAt: -1 })
      .limit(500);
    res.json({ success: true, data: rows.map(view) });
  } catch (error) {
    next(error);
  }
};

/** POST /appointments { userId, role, societyId, termStart?, termEnd? } */
const propose = async (req, res, next) => {
  try {
    const {
      userId,
      role: roleName,
      societyId = null,
      termStart,
      termEnd = null,
    } = req.body || {};
    if (
      !mongoose.isValidObjectId(userId) ||
      typeof roleName !== "string" ||
      (societyId && !mongoose.isValidObjectId(societyId))
    ) {
      return fail(
        res,
        400,
        "VALIDATION_ERROR",
        "A user, a role and a valid unit are required",
      );
    }
    const start = termStart ? new Date(termStart) : new Date();
    const end = termEnd ? new Date(termEnd) : null;
    if (
      Number.isNaN(start.getTime()) ||
      (end && (Number.isNaN(end.getTime()) || end <= start))
    ) {
      return fail(res, 400, "VALIDATION_ERROR", "The term dates are not valid");
    }
    const may = await rights(req, societyId);
    if (!may.canPropose)
      return fail(
        res,
        403,
        "PERMISSION_DENIED",
        "You cannot report officers for this unit",
      );

    const [user, role, society] = await Promise.all([
      User.findById(userId).select("_id"),
      Role.findOne({ name: roleName }),
      societyId ? Society.findById(societyId).select("_id") : null,
    ]);
    if (!user || !role || (societyId && !society))
      return fail(res, 404, "NOT_FOUND", "User, role or unit not found");
    if (role.scope === "society" && !societyId)
      return fail(res, 400, "VALIDATION_ERROR", "This position needs a unit");
    if (!may.isSuperAdmin && !UNIT_POSITION.test(role.name)) {
      return fail(
        res,
        403,
        "PERMISSION_DENIED",
        "Only the super admin can appoint this position",
      );
    }
    if (String(user._id) === String(req.user._id) && !may.isSuperAdmin) {
      return fail(res, 403, "PERMISSION_DENIED", "You cannot appoint yourself");
    }

    await adoptUserRole(userId);
    const approved = may.canApprove;
    const created = await Appointment.create({
      user: userId,
      role: role._id,
      society: societyId,
      termStart: start,
      termEnd: end,
      status: approved ? "approved" : "pending",
      proposedBy: req.user._id,
      approvedBy: approved ? req.user._id : null,
    });
    invalidateCache(userId);
    await audit(
      req,
      `${approved ? "Appointed" : "Proposed"} ${role.name} for user ${userId}`,
    );
    res
      .status(201)
      .json({
        success: true,
        data: { id: String(created._id), status: created.status },
      });
  } catch (error) {
    next(error);
  }
};

/** POST /appointments/:id/approve and /:id/end */
const change = (status) => async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id))
      return fail(res, 400, "VALIDATION_ERROR", "Invalid ID format");
    const appointment = await Appointment.findById(req.params.id).populate(
      "role",
    );
    if (!appointment)
      return fail(res, 404, "NOT_FOUND", "Appointment not found");
    const may = await rights(req, appointment.society);
    if (!may.canApprove)
      return fail(
        res,
        403,
        "PERMISSION_DENIED",
        "Only the unit's faculty advisor or the super admin can do this",
      );
    if (String(appointment.user) === String(req.user._id))
      return fail(
        res,
        403,
        "PERMISSION_DENIED",
        "You cannot change your own appointment",
      );
    if (
      !may.isSuperAdmin &&
      (isSuper(appointment) || !UNIT_POSITION.test(appointment.role.name))
    ) {
      return fail(
        res,
        403,
        "PERMISSION_DENIED",
        "Only the super admin can change this position",
      );
    }
    if (status === "approved" && appointment.status !== "pending")
      return fail(
        res,
        422,
        "INVALID_STATE",
        "Only a pending appointment can be approved",
      );

    appointment.status = status;
    if (status === "approved") appointment.approvedBy = req.user._id;
    if (status === "ended") appointment.termEnd = new Date();
    await appointment.save();
    invalidateCache(String(appointment.user));
    await audit(req, `Appointment ${req.params.id} ${status}`);
    res.json({ success: true, data: { id: req.params.id, status } });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  myUnits,
  list,
  propose,
  approve: change("approved"),
  end: change("ended"),
};
