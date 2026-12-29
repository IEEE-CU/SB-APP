"use strict";

// What the task services have in common: the unit lock, the default statuses, loading a task
// the caller may see, the activity history and the API shape.

const { prisma } = require("../../config/prisma");
const { ServiceError } = require("../serviceError");
const { logAudit } = require("../auditLogger");
const { canSee, abilities, forbidden } = require("./access");

// Every unit starts with these; the migration that introduced them inserts the same list.
const DEFAULT_STATUSES = [
  ["To do", "#64748b", "open"],
  ["In progress", "#3b82f6", "open"],
  ["In review", "#a855f7", "open"],
  ["On hold", "#f59e0b", "open"],
  ["Done", "#22c55e", "done"],
  ["Cancelled", "#ef4444", "cancelled"],
];

const notFound = (what = "Task") => new ServiceError(404, `${what} not found`);

/**
 * Serialises the structural changes of one unit's tasks (ordering, statuses, subtasks,
 * blockers), so two people cannot interleave into a state neither of them made.
 */
async function lockUnit(tx, societyId) {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`tasks:${societyId}`}))`;
}

async function ensureStatuses(db, societyId) {
  if (await db.taskStatusDef.count({ where: { societyId } })) return;
  await db.taskStatusDef.createMany({
    data: DEFAULT_STATUSES.map(([name, color, category], position) => ({
      societyId,
      name,
      color,
      category,
      position,
    })),
    skipDuplicates: true,
  });
}

/** The position at the bottom of a column. */
async function endOfColumn(tx, societyId, statusId) {
  const { _max } = await tx.task.aggregate({
    where: { societyId, statusId },
    _max: { position: true },
  });
  return (_max.position ?? -1) + 1;
}

const person = { select: { id: true, name: true } };

const CARD_INCLUDE = {
  society: { select: { id: true, name: true, shortName: true } },
  list: { select: { id: true, name: true } },
  status: { select: { id: true, name: true, color: true, category: true } },
  assignees: { select: { userId: true, user: person } },
  blockedBy: {
    select: {
      blockerId: true,
      blocker: { select: { status: { select: { category: true } } } },
    },
  },
  subtasks: { select: { status: { select: { category: true } } } },
  checklist: { select: { done: true } },
  _count: { select: { comments: true, attachments: true } },
};

/** A task as lists, boards and calendars show it. */
function taskToApi(row) {
  const { assignees, blockedBy, subtasks, checklist, _count, ...task } = row;
  const finished = (s) => s.status.category !== "open";
  return {
    ...task,
    completed: task.status.category === "done",
    assignees: assignees.map((a) => a.user),
    blockedBy: blockedBy.map((b) => b.blockerId),
    blocked: blockedBy.some((b) => !finished(b.blocker)),
    subtaskCount: subtasks.length,
    subtaskDone: subtasks.filter(finished).length,
    checklistCount: checklist.length,
    checklistDone: checklist.filter((i) => i.done).length,
    commentCount: _count.comments,
    attachmentCount: _count.attachments,
  };
}

/**
 * The task, if the caller may see it and do `ability` with it. A task they may not see
 * answers the same as one that does not exist when it is private; otherwise 403, so the
 * screen can say why.
 */
async function loadTask(db, ctx, taskId, ability) {
  const task = await db.task.findUnique({
    where: { id: taskId },
    include: {
      assignees: { select: { userId: true } },
      status: { select: { category: true } },
    },
  });
  if (!task || (task.isPrivate && task.createdById !== ctx.userId))
    throw notFound();
  if (!canSee(ctx, task))
    throw forbidden("You do not have access to this unit's tasks");
  if (ability && !abilities(ctx, task)[ability]) throw forbidden();
  return task;
}

/** Runs `work(tx, task)` under the task's unit lock, on the state after taking it. */
async function withTask(ctx, taskId, ability, work) {
  const first = await loadTask(prisma, ctx, taskId, ability);
  return prisma.$transaction(async (tx) => {
    await lockUnit(tx, first.societyId);
    return work(tx, await loadTask(tx, ctx, taskId, ability));
  });
}

/** Adds lines to the task's history ("moved it to Done"). */
async function record(tx, ctx, taskId, lines) {
  if (!lines.length) return;
  const now = Date.now();
  await tx.taskActivity.createMany({
    data: lines.map((text, i) => ({
      taskId,
      actorId: ctx.userId,
      text,
      createdAt: new Date(now + i),
    })),
  });
}

/** The audit trail for shared tasks. A private task's content is nobody's business. */
async function audit(tx, ctx, action, task, method) {
  if (task.isPrivate) return;
  await logAudit({
    tx,
    user: ctx.userId,
    action,
    module: "community_hub",
    route: `/tasks/${task.id}`,
    method,
    result: "allowed",
    metadata: { taskId: task.id, societyId: task.societyId },
  });
}

module.exports = {
  DEFAULT_STATUSES,
  CARD_INCLUDE,
  notFound,
  lockUnit,
  ensureStatuses,
  endOfColumn,
  taskToApi,
  loadTask,
  withTask,
  record,
  audit,
};
