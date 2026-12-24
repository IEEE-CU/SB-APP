const { prisma } = require("../../config/prisma");
const { isValidId } = require("../../db/ids");
const { lockUser } = require("../../db/locks");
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
} = require("../../services/appointments");
const { logAudit } = require("../../services/auditLogger");
const {
  reauthorizeAfterAccessChange,
} = require("../../services/presenceService");
const { roleKey } = require("../../utils/roleKey");
const {
  notify,
  deliver,
  appointmentApproversOf,
} = require("../../services/notifications");

const fail = (res, status, code, message) =>
  res.status(status).json({ success: false, error: { code, message } });

// Positions a unit may report itself; everything else is the super admin's.
const UNIT_POSITION = /^society_(?!faculty_advisor)/;

const view = (a) => ({
  id: a.id,
  user: a.user?.name
    ? { id: a.user.id, name: a.user.name, email: a.user.email }
    : a.userId,
  role: a.role?.name,
  roleKey: roleKey(a.role?.name, a.society?.shortName),
  societyId: unitOf(a) || null,
  societyName: a.society?.name || null,
  termStart: a.termStart,
  termEnd: a.termEnd,
  status: a.status,
});

// Pass the transaction client so the audit row commits (or rolls back) with the change.
const audit = (req, reason, tx) =>
  logAudit({
    tx,
    user: req.user.id,
    action: "appointment",
    module: "members",
    route: req.originalUrl,
    method: req.method,
    result: "allowed",
    reason,
    ipAddress: req.ip,
  });

const positionOf = (role, society) =>
  `${role.displayName}${society ? `, ${society.name}` : ""}`;

/** GET /me/units - the units this account may work in. */
const myUnits = async (req, res, next) => {
  try {
    const all = await appointmentsOf(req.user.id);
    const units = all
      .filter((a) => isActive(a))
      .map((a) => ({
        societyId: unitOf(a) || null,
        name: a.society?.name || "Student Branch",
        shortName: a.society?.shortName || "SB",
        role: a.role.name,
        roleKey: roleKey(a.role.name, a.society?.shortName),
      }));
    const seesAll = all.some((a) => isActive(a) && isBranchWide(a));

    res.json({ success: true, data: { seesAll, units } });
  } catch (error) {
    next(error);
  }
};

/** What the caller may do about appointments in `societyId`. */
const rights = async (req, societyId) => {
  const resolved = await resolvePermissions(req.user.id);
  const isSuperAdmin = Boolean(req.user.isSuperAdmin);
  const ownUnit = Boolean(societyId) && resolved.scope.societyId === societyId;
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
    if (societyId && !isValidId(societyId))
      return fail(res, 400, "VALIDATION_ERROR", "societyId is not valid");
    const { canView } = await rights(req, societyId);
    if (!canView)
      return fail(
        res,
        403,
        "PERMISSION_DENIED",
        "You cannot view this unit's officers",
      );
    const rows = await prisma.appointment.findMany({
      where: societyId ? { societyId } : {},
      include: {
        user: { select: { id: true, name: true, email: true } },
        role: true,
        society: true,
      },
      orderBy: { createdAt: "desc" },
      take: 500,
    });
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
      !isValidId(userId) ||
      typeof roleName !== "string" ||
      (societyId && !isValidId(societyId))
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
      prisma.user.findUnique({
        where: { id: userId },
        select: { id: true, name: true },
      }),
      prisma.role.findUnique({ where: { name: roleName } }),
      societyId
        ? prisma.society.findUnique({
            where: { id: societyId },
            select: { id: true, name: true },
          })
        : null,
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
    if (user.id === req.user.id && !may.isSuperAdmin) {
      return fail(res, 403, "PERMISSION_DENIED", "You cannot appoint yourself");
    }

    const approved = may.canApprove;
    // The appointment and its audit row commit together or not at all.
    const { created, notifications } = await prisma.$transaction(async (tx) => {
      const row = await tx.appointment.create({
        data: {
          userId,
          roleId: role.id,
          societyId,
          termStart: start,
          termEnd: end,
          status: approved ? "approved" : "pending",
          proposedById: req.user.id,
          approvedById: approved ? req.user.id : null,
        },
      });
      await audit(
        req,
        `${approved ? "Appointed" : "Proposed"} ${role.name} for user ${userId}`,
        tx,
      );
      const position = positionOf(role, society);
      const sent = approved
        ? await notify(tx, {
            recipients: [userId],
            actorId: req.user.id,
            type: "appointment",
            title: "New position",
            message: `You were appointed ${position}`,
            link: "/profile",
          })
        : await notify(tx, {
            recipients: await appointmentApproversOf(
              tx,
              societyId,
              req.user.id,
            ),
            actorId: req.user.id,
            type: "appointment",
            title: "Officer waiting for approval",
            message: `${req.user.name} proposed ${user.name} as ${position}`,
            link: "/officers",
            societyId,
          });
      return { created: row, notifications: sent };
    });
    invalidateCache(userId);
    deliver(req.app?.get("io"), notifications);
    res.status(201).json({
      success: true,
      data: { id: created.id, status: created.status },
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Approved: the new officer and whoever proposed them. Ended: the officer. A proposal that is
 * ended before approval was turned down, which only concerns the person who proposed it.
 */
async function notifyChanged(tx, req, appointment, from, to) {
  if (from === to) return [];
  const position = positionOf(appointment.role, appointment.society);
  const base = { actorId: req.user.id, type: "appointment" };
  const toProposer = (title, verb) =>
    notify(tx, {
      ...base,
      recipients: [appointment.proposedById],
      title,
      message: `${appointment.user.name} as ${position} was ${verb}`,
      link: "/officers",
      societyId: appointment.societyId,
    });
  const toOfficer = (title, message) =>
    notify(tx, {
      ...base,
      recipients: [appointment.userId],
      title,
      message,
      link: "/profile",
    });

  if (to === "approved") {
    return [
      ...(await toOfficer("New position", `You were appointed ${position}`)),
      ...(await toProposer("Officer approved", "approved")),
    ];
  }
  if (from === "pending")
    return toProposer("Officer not approved", "turned down");
  return toOfficer("Position ended", `Your position as ${position} has ended`);
}

/** POST /appointments/:id/approve and /:id/end */
const change = (status) => async (req, res, next) => {
  try {
    if (!isValidId(req.params.id))
      return fail(res, 400, "VALIDATION_ERROR", "Invalid ID format");
    const appointment = await prisma.appointment.findUnique({
      where: { id: req.params.id },
      include: {
        role: true,
        society: { select: { name: true } },
        user: { select: { name: true } },
      },
    });
    if (!appointment)
      return fail(res, 404, "NOT_FOUND", "Appointment not found");
    const may = await rights(req, appointment.societyId);
    if (!may.canApprove)
      return fail(
        res,
        403,
        "PERMISSION_DENIED",
        "Only the unit's faculty advisor or the super admin can do this",
      );
    if (appointment.userId === req.user.id)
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

    // The status change and its audit row are one transaction. Approving is a conditional
    // update (only a row that is still "pending" changes), so two approvers racing cannot
    // both succeed: the loser matches zero rows and gets the same 422 as a late request.
    const data = { status };
    if (status === "approved") data.approvedById = req.user.id;
    if (status === "ended") data.termEnd = new Date();
    let notifications = [];
    const changed = await prisma.$transaction(async (tx) => {
      // What it was at the moment of the change decides who is told; the lock makes a second
      // "end" see "ended" and tell nobody.
      // Everyone this writes a reference to (officer, proposer, approver), before the
      // appointment and always in the same order: two crossed approvals cannot deadlock.
      const people = [
        appointment.userId,
        appointment.proposedById,
        req.user.id,
      ].filter(Boolean);
      for (const id of [...new Set(people)].sort()) await lockUser(tx, id);
      const [before] =
        await tx.$queryRaw`SELECT status::text AS status FROM appointments WHERE id = ${appointment.id}::uuid FOR UPDATE`;
      const result = await tx.appointment.updateMany({
        where:
          status === "approved"
            ? { id: appointment.id, status: "pending" }
            : { id: appointment.id },
        data,
      });
      if (result.count === 0) return false;
      await audit(req, `Appointment ${req.params.id} ${status}`, tx);
      notifications = await notifyChanged(
        tx,
        req,
        appointment,
        before.status,
        status,
      );
      return true;
    });
    if (!changed)
      return fail(
        res,
        422,
        "INVALID_STATE",
        "Only a pending appointment can be approved",
      );
    invalidateCache(appointment.userId);
    deliver(req.app?.get("io"), notifications);
    await reauthorizeAfterAccessChange(req);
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
