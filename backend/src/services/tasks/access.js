"use strict";

// Who may see and change tasks. It follows the rest of the app: the caller acts under one
// appointment, the branch reads every unit and changes only its own, super admins do both.
//
// A private task belongs to the person who made it and nobody else, whatever their role.

const { prisma } = require("../../config/prisma");
const { resolvePermissions } = require("../resolvePermissions");
const { isGrantingLevel } = require("../../middleware/rbac");
const { ServiceError } = require("../serviceError");
const { activeNow, GRANTING } = require("../notifications");

const forbidden = (message = "You do not have permission to do this") =>
  new ServiceError(403, message);

const noUnitAccess = () =>
  forbidden("You do not have access to this unit's tasks");

async function contextFor(user) {
  const { role, scope, permissions } = await resolvePermissions(user.id);
  const userId = String(user.id);
  const unit = scope.societyId ? String(scope.societyId) : null;
  const everywhere = role === "sb_branch_counselor" || scope.type === "global";
  const granted = (action) =>
    isGrantingLevel(permissions[`community_hub:${action}`]);

  const ctx = {
    userId,
    name: user.name,
    isSuperAdmin: Boolean(user.isSuperAdmin),
    homeSocietyId: user.societyId ? String(user.societyId) : null,
    unit,
    /** Reads every unit's shared tasks. */
    readsAll:
      granted("view") && (everywhere || scope.type === "student_branch"),
  };
  ctx.canRead = (societyId) =>
    ctx.readsAll ||
    (granted("view") && scope.type !== "none" && unit === societyId);
  ctx.can = (action, societyId) =>
    ctx.canRead(societyId) &&
    granted(action) &&
    (everywhere || unit === societyId);
  return ctx;
}

/** Whether the caller may see this task at all. */
const canSee = (ctx, task) =>
  task.isPrivate
    ? task.createdById === ctx.userId
    : ctx.canRead(task.societyId);

/** What the caller may do with a task they can see. `task.assignees` must be loaded. */
function abilities(ctx, task) {
  if (task.isPrivate)
    return { edit: true, contribute: true, comment: true, delete: true };
  const creator = task.createdById === ctx.userId;
  const assignee = (task.assignees || []).some((a) => a.userId === ctx.userId);
  const edit = creator || ctx.can("edit", task.societyId);
  return {
    edit,
    // Change the status, tick the checklist, attach files.
    contribute: edit || assignee,
    comment: edit || assignee || ctx.can("create", task.societyId),
    delete: creator || ctx.can("delete", task.societyId),
  };
}

/** The Prisma filter for every task the caller may see. */
function visibleWhere(ctx) {
  const own = { isPrivate: true, createdById: ctx.userId };
  if (ctx.readsAll) return { OR: [own, { isPrivate: false }] };
  if (ctx.unit && ctx.canRead(ctx.unit))
    return { OR: [own, { isPrivate: false, societyId: ctx.unit }] };
  return own;
}

/**
 * Every unit where the person currently holds a position that lets them read the hub,
 * whichever appointment this request acts under. Used for their own work list.
 */
async function reachableUnits(userId) {
  const rows = await prisma.appointment.findMany({
    where: { AND: [activeNow(), { userId }] },
    select: {
      societyId: true,
      role: {
        select: {
          level: true,
          scope: true,
          permissions: {
            where: {
              permission: { key: "community_hub:view" },
              accessLevel: { in: GRANTING },
            },
            select: { roleId: true },
          },
        },
      },
    },
  });
  const ids = new Set();
  for (const { societyId, role } of rows) {
    if (!role) continue;
    const grants = role.permissions.length > 0;
    if (
      role.level === "super_admin" ||
      (grants && ["student_branch", "global"].includes(role.scope))
    )
      return { all: true, ids: [] };
    if (grants && societyId) ids.add(societyId);
  }
  return { all: false, ids: [...ids] };
}

module.exports = {
  forbidden,
  noUnitAccess,
  contextFor,
  canSee,
  abilities,
  visibleWhere,
  reachableUnits,
};
