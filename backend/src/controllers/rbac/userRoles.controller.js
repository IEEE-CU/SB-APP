const mongoose = require("mongoose");
const User = require("../../models/User");
const Role = require("../../models/Role");
const Society = require("../../models/Society");
const { invalidateCache } = require("../../services/resolvePermissions");
const Appointment = require("../../models/Appointment");
const { isActive, isSuper } = require("../../services/appointments");
const { roleKey } = require("../../utils/roleKey");
const { logAudit } = require("../../services/auditLogger");
const {
  reauthorizeAfterAccessChange,
} = require("../../services/presenceService");

const fail = (res, status, code, message) =>
  res.status(status).json({ success: false, error: { code, message } });

/** GET /user-roles - every user with their current active appointment and society. */
const listUserRoles = async (req, res, next) => {
  try {
    const [users, appointments, societies] = await Promise.all([
      User.find({}).select("name email").sort({ name: 1 }).lean(),
      Appointment.find({ status: "approved" }).populate("role").lean(),
      Society.find({}).select("shortName").lean(),
    ]);
    const shortNames = new Map(
      societies.map((s) => [String(s._id), s.shortName]),
    );
    const now = new Date();
    const byUser = new Map();
    for (const a of appointments) {
      if (!isActive(a, now)) continue;
      const uid = String(a.user);
      const prev = byUser.get(uid);
      if (!prev || (!isSuper(prev) && isSuper(a))) {
        byUser.set(uid, a);
      }
    }
    res.json({
      success: true,
      data: users.map((u) => {
        const a = byUser.get(String(u._id));
        return {
          id: String(u._id),
          name: u.name,
          email: u.email,
          role: a?.role?.name || null,
          societyId: a?.society ? String(a.society) : null,
          roleKey: roleKey(a?.role?.name, shortNames.get(String(a?.society))),
        };
      }),
    });
  } catch (error) {
    next(error);
  }
};

/**
 * PUT /user-roles/:userId  { role: "society_chair", societyId?: "..." }
 * Ends existing active/pending appointments and creates a new approved Appointment.
 */
const assignUserRole = async (req, res, next) => {
  try {
    const { userId } = req.params;
    const { role: roleName, societyId = null } = req.body || {};

    if (!mongoose.isValidObjectId(userId) || typeof roleName !== "string") {
      return fail(
        res,
        400,
        "VALIDATION_ERROR",
        "A valid user and role are required",
      );
    }
    if (societyId !== null && !mongoose.isValidObjectId(societyId)) {
      return fail(res, 400, "VALIDATION_ERROR", "societyId is not valid");
    }
    // Stops the last super admin from locking themselves out.
    if (String(req.user._id) === userId) {
      return fail(res, 422, "INVALID_STATE", "You cannot change your own role");
    }

    const [user, role, society] = await Promise.all([
      User.findById(userId).select("_id"),
      Role.findOne({ name: roleName.toLowerCase().trim() }),
      societyId ? Society.findById(societyId).select("_id") : null,
    ]);
    if (!user) return fail(res, 404, "NOT_FOUND", "User not found");
    if (!role) return fail(res, 404, "NOT_FOUND", "Role not found");
    if (societyId && !society)
      return fail(res, 404, "NOT_FOUND", "Society not found");
    if (role.scope === "society" && !societyId) {
      return fail(res, 400, "VALIDATION_ERROR", "This role needs a society");
    }

    await Appointment.updateMany(
      { user: userId, status: { $ne: "ended" } },
      { status: "ended", termEnd: new Date() },
    );
    await Appointment.create({
      user: userId,
      role: role._id,
      society: societyId,
      status: "approved",
      proposedBy: req.user._id,
      approvedBy: req.user._id,
    });
    invalidateCache(userId);
    await reauthorizeAfterAccessChange(req);

    await logAudit({
      user: req.user._id,
      action: "role_assignment",
      module: "roles_access",
      route: req.originalUrl,
      method: req.method,
      result: "allowed",
      reason: `Assigned ${role.name} to user ${userId}`,
      ipAddress: req.ip,
    });

    res.json({
      success: true,
      data: { id: userId, role: role.name, societyId },
    });
  } catch (error) {
    next(error);
  }
};

module.exports = { listUserRoles, assignUserRole };
