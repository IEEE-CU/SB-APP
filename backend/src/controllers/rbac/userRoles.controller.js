const { prisma } = require("../../config/prisma");
const { isValidId } = require("../../db/ids");
const { lockUsers } = require("../../db/locks");
const { invalidateCache } = require("../../services/resolvePermissions");
const { isActive, isSuper } = require("../../services/appointments");
const { roleKey } = require("../../utils/roleKey");
const { notify, deliver } = require("../../services/notifications");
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
      prisma.user.findMany({
        select: { id: true, name: true, email: true },
        orderBy: { name: "asc" },
      }),
      prisma.appointment.findMany({
        where: { status: "approved" },
        include: { role: true },
      }),
      prisma.society.findMany({ select: { id: true, shortName: true } }),
    ]);
    const shortNames = new Map(societies.map((s) => [s.id, s.shortName]));
    const now = new Date();
    const byUser = new Map();
    for (const a of appointments) {
      if (!isActive(a, now)) continue;
      const uid = a.userId;
      const prev = byUser.get(uid);
      if (!prev || (!isSuper(prev) && isSuper(a))) {
        byUser.set(uid, a);
      }
    }
    res.json({
      success: true,
      data: users.map((u) => {
        const a = byUser.get(u.id);
        return {
          id: u.id,
          name: u.name,
          email: u.email,
          role: a?.role?.name || null,
          societyId: a?.societyId || null,
          roleKey: roleKey(a?.role?.name, shortNames.get(a?.societyId)),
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

    if (!isValidId(userId) || typeof roleName !== "string") {
      return fail(
        res,
        400,
        "VALIDATION_ERROR",
        "A valid user and role are required",
      );
    }
    if (societyId !== null && !isValidId(societyId)) {
      return fail(res, 400, "VALIDATION_ERROR", "societyId is not valid");
    }
    // Stops the last super admin from locking themselves out.
    if (req.user.id === userId) {
      return fail(res, 422, "INVALID_STATE", "You cannot change your own role");
    }

    const [user, role, society] = await Promise.all([
      prisma.user.findUnique({ where: { id: userId }, select: { id: true } }),
      prisma.role.findUnique({
        where: { name: roleName.toLowerCase().trim() },
      }),
      societyId
        ? prisma.society.findUnique({
            where: { id: societyId },
            select: { id: true, name: true },
          })
        : null,
    ]);
    if (!user) return fail(res, 404, "NOT_FOUND", "User not found");
    if (!role) return fail(res, 404, "NOT_FOUND", "Role not found");
    if (societyId && !society)
      return fail(res, 404, "NOT_FOUND", "Society not found");
    if (role.scope === "society" && !societyId) {
      return fail(res, 400, "VALIDATION_ERROR", "This role needs a society");
    }

    // Ending the old appointments, creating the new one and writing the audit row are ONE
    // transaction: a failure anywhere leaves the person with their previous role intact and
    // no audit row for a change that did not happen. The user row is locked first so two
    // concurrent assignments for the same person run one after the other and cannot both
    // end up "approved".
    const notifications = await prisma.$transaction(async (tx) => {
      // The actor too: the new appointment refers to them (see lockUsers).
      await lockUsers(tx, [userId, req.user.id]);
      await tx.appointment.updateMany({
        where: { userId, status: { not: "ended" } },
        data: { status: "ended", termEnd: new Date() },
      });
      await tx.appointment.create({
        data: {
          userId,
          roleId: role.id,
          societyId,
          status: "approved",
          proposedById: req.user.id,
          approvedById: req.user.id,
        },
      });
      await logAudit({
        tx,
        user: req.user.id,
        action: "role_assignment",
        module: "roles_access",
        route: req.originalUrl,
        method: req.method,
        result: "allowed",
        reason: `Assigned ${role.name} to user ${userId}`,
        ipAddress: req.ip,
      });
      return notify(tx, {
        recipients: [userId],
        actorId: req.user.id,
        type: "appointment",
        title: "Your role changed",
        message: `You are now ${role.displayName}${society ? `, ${society.name}` : ""}`,
        link: "/profile",
      });
    });

    // After the commit: forget the cached permissions and re-check live sockets.
    invalidateCache(userId);
    deliver(req.app?.get("io"), notifications);
    await reauthorizeAfterAccessChange(req);

    res.json({
      success: true,
      data: { id: userId, role: role.name, societyId },
    });
  } catch (error) {
    next(error);
  }
};

module.exports = { listUserRoles, assignUserRole };
