"use strict";

// Listing, creating, changing and deleting tasks.

const { prisma } = require("../../config/prisma");
const { toDate } = require("../../db/coerce");
const { startOfToday } = require("../../utils/branchDay");
const { ServiceError } = require("../serviceError");
const { deliver, withHubAccess } = require("../notifications");
const {
  forbidden,
  noUnitAccess,
  contextFor,
  abilities,
  visibleWhere,
  reachableUnits,
} = require("./access");
const input = require("./input");
const shared = require("./shared");
const notices = require("./notify");
const { removeBlobs } = require("./blobs");

const LIST_LIMIT = 1000;
const MAX_ASSIGNEES = 50;
const MAX_BLOCKERS = 50;
const MAX_SUBTASKS = 100;
const { fail, has } = input;

const ORDER = [{ position: "asc" }, { createdAt: "asc" }, { id: "asc" }];

async function page(where) {
  const [rows, total] = await Promise.all([
    prisma.task.findMany({
      where,
      include: shared.CARD_INCLUDE,
      orderBy: ORDER,
      take: LIST_LIMIT,
    }),
    prisma.task.count({ where }),
  ]);
  return {
    data: rows.map(shared.taskToApi),
    count: rows.length,
    total,
    truncated: total > rows.length,
  };
}

const queryString = (value, field) => {
  if (value === undefined || value === "") return undefined;
  if (typeof value !== "string") throw fail(`${field} must be a string`);
  return value;
};

/** Every task the caller may see, narrowed by unit, list, assignee, text and due date. */
async function listTasks(user, query) {
  const ctx = await contextFor(user);
  const and = [visibleWhere(ctx)];

  const societyId = queryString(query.societyId, "societyId");
  if (societyId) {
    const unit = input.id(societyId, "societyId");
    if (!ctx.canRead(unit) && unit !== ctx.homeSocietyId) throw noUnitAccess();
    and.push({ societyId: unit });
  }
  const listId = queryString(query.listId, "listId");
  if (listId) and.push({ listId: input.id(listId, "listId") });
  if (query.mine === "true")
    and.push({ assignees: { some: { userId: ctx.userId } } });
  const q = queryString(query.q, "q");
  if (q)
    and.push({
      title: { contains: input.text(q, "q", 200), mode: "insensitive" },
    });
  const from = queryString(query.dueFrom, "dueFrom");
  const to = queryString(query.dueTo, "dueTo");
  if (from || to) {
    const dueDate = {};
    if (from) dueDate.gte = input.date(from, "dueFrom");
    if (to) dueDate.lte = input.date(to, "dueTo");
    and.push({ dueDate });
  }
  // unfinished work whose day has passed: what the dashboard counts
  if (query.overdue === "true")
    and.push({
      isPrivate: false,
      status: { category: "open" },
      dueDate: { lt: startOfToday() },
    });
  return page({ AND: and });
}

/** The caller's own unfinished work, across every unit they belong to. */
async function myTasks(user) {
  const userId = String(user.id);
  const units = await reachableUnits(userId);
  const assigned = {
    isPrivate: false,
    assignees: { some: { userId } },
    ...(units.all ? {} : { societyId: { in: units.ids } }),
  };
  const mine = await page({
    AND: [
      { status: { category: "open" } },
      { OR: [{ isPrivate: true, createdById: userId }, assigned] },
    ],
  });
  // So each row can be ticked or moved, whichever unit it is in.
  const statuses = await prisma.taskStatusDef.findMany({
    where: {
      societyId: { in: [...new Set(mine.data.map((t) => t.societyId))] },
    },
    orderBy: [{ position: "asc" }, { name: "asc" }, { id: "asc" }],
  });
  return { ...mine, statuses };
}

/** The unit a new task goes into (the policy personal tasks always had). */
async function privateUnit(ctx, requested) {
  const noSociety = () =>
    forbidden("You must belong to a society to create tasks");
  if (requested) {
    const unit = input.id(requested, "societyId");
    if (
      !(await prisma.society.findUnique({
        where: { id: unit },
        select: { id: true },
      }))
    )
      throw new ServiceError(404, "Society not found.");
    if (!ctx.isSuperAdmin && unit !== ctx.homeSocietyId && unit !== ctx.unit) {
      if (!ctx.homeSocietyId) throw noSociety();
      throw forbidden("Access restricted to your own society");
    }
    return unit;
  }
  if (ctx.homeSocietyId) return ctx.homeSocietyId;
  if (ctx.isSuperAdmin) throw fail("Society ID is required");
  throw noSociety();
}

async function sharedUnit(ctx, requested) {
  const unit = requested
    ? input.id(requested, "societyId")
    : ctx.unit || ctx.homeSocietyId;
  if (!unit) {
    if (ctx.isSuperAdmin) throw fail("Society ID is required");
    throw forbidden("You must belong to a society to create tasks");
  }
  if (
    !(await prisma.society.findUnique({
      where: { id: unit },
      select: { id: true },
    }))
  )
    throw new ServiceError(404, "Society not found.");
  if (!ctx.can("create", unit))
    throw forbidden("You cannot add tasks to this unit");
  return unit;
}

/** The fields that are only words, numbers and dates. */
function plainFields(body) {
  const data = {};
  if (has(body, "title"))
    data.title = input.text(body.title, "title", 200, { required: true });
  if (has(body, "description"))
    data.description = input.text(body.description, "description", 20000);
  if (has(body, "label")) data.label = input.text(body.label, "label", 40);
  if (has(body, "priority"))
    data.priority = input.oneOf(body.priority, "priority", input.PRIORITIES);
  if (has(body, "dueDate"))
    data.dueDate = toDate(input.date(body.dueDate, "dueDate"));
  return data;
}

async function statusOf(tx, societyId, statusId) {
  const status = await tx.taskStatusDef.findUnique({
    where: { id: statusId },
  });
  if (!status || status.societyId !== societyId)
    throw fail("statusId must be a status of this unit");
  return status;
}

async function checkList(tx, societyId, listId) {
  if (!listId) return;
  const list = await tx.taskList.findUnique({
    where: { id: listId },
    select: { societyId: true },
  });
  if (!list || list.societyId !== societyId)
    throw fail("listId must be a list of this unit");
}

/** Only people who can see the unit may be given its tasks. */
async function checkAssignees(tx, societyId, userIds) {
  if (!userIds.length) return;
  const allowed = new Set(await withHubAccess(tx, userIds, societyId));
  if (userIds.some((userId) => !allowed.has(userId)))
    throw fail("Everyone assigned must be a member of this unit");
}

/** Blockers are other tasks of the same kind (and unit), and never form a loop. */
async function checkBlockers(tx, ctx, task, blockerIds) {
  if (!blockerIds.length) return;
  if (blockerIds.includes(task.id)) throw fail("A task cannot block itself");
  const found = await tx.task.count({
    where: {
      id: { in: blockerIds },
      ...(task.isPrivate
        ? { isPrivate: true, createdById: ctx.userId }
        : { isPrivate: false, societyId: task.societyId }),
    },
  });
  if (found !== blockerIds.length)
    throw fail(
      task.isPrivate
        ? "blockedBy must list ids of your own tasks"
        : "blockedBy must list tasks of this unit",
    );
  // Walk what the new blockers wait on: reaching this task would close a loop.
  const seen = new Set(blockerIds);
  let frontier = blockerIds;
  while (frontier.length) {
    const rows = await tx.taskBlocker.findMany({
      where: { taskId: { in: frontier } },
      select: { blockerId: true },
    });
    frontier = [];
    for (const { blockerId } of rows) {
      if (blockerId === task.id)
        throw fail("Those tasks already wait on this one");
      if (!seen.has(blockerId)) {
        seen.add(blockerId);
        frontier.push(blockerId);
      }
    }
  }
}

async function checkParent(tx, ctx, task, parentId) {
  if (!parentId) return null;
  if (parentId === task.id) throw fail("A task cannot be its own subtask");
  const parent = await shared.loadTask(tx, ctx, parentId, "contribute");
  if (
    parent.societyId !== task.societyId ||
    parent.isPrivate !== task.isPrivate
  )
    throw fail("A subtask belongs to the same unit and visibility");
  if (parent.parentId) throw fail("A subtask cannot have subtasks of its own");
  if ((await tx.task.count({ where: { parentId } })) >= MAX_SUBTASKS)
    throw fail(`A task can have at most ${MAX_SUBTASKS} subtasks`);
  return parent;
}

/** Puts a task just before another of its column, renumbering what follows. */
async function placeBefore(tx, task, statusId, beforeId) {
  const rows = await tx.task.findMany({
    where: { societyId: task.societyId, statusId, id: { not: task.id } },
    select: { id: true, position: true },
    orderBy: ORDER,
  });
  let at = rows.findIndex((r) => r.id === beforeId);
  if (at < 0) at = rows.length;
  rows.splice(at, 0, { id: task.id, position: null });
  for (const [position, row] of rows.entries()) {
    if (row.position === position) continue;
    // Raw, so moving a neighbour does not count as editing it.
    await tx.$executeRaw`UPDATE tasks SET position = ${position} WHERE id = ${row.id}::uuid`;
  }
}

async function createTask(user, body, io) {
  const ctx = await contextFor(user);
  // Sharing is always asked for. A subtask that says nothing is as visible as its parent.
  let isPrivate = true;
  if (has(body, "isPrivate"))
    isPrivate = input.bool(body.isPrivate, "isPrivate");
  else if (has(body, "parentId") && body.parentId) {
    const parent = await shared.loadTask(
      prisma,
      ctx,
      input.id(body.parentId, "parentId"),
    );
    isPrivate = parent.isPrivate;
  }
  const societyId = isPrivate
    ? await privateUnit(ctx, body.societyId)
    : await sharedUnit(ctx, body.societyId);

  const data = plainFields(body);
  if (data.title === undefined) throw fail("Task title is required");
  const listId = has(body, "listId")
    ? input.optionalId(body.listId, "listId")
    : null;
  const parentId = has(body, "parentId")
    ? input.optionalId(body.parentId, "parentId")
    : null;
  const statusId = has(body, "statusId")
    ? input.optionalId(body.statusId, "statusId")
    : null;
  const assignees = has(body, "assignees")
    ? input.idList(body.assignees, "assignees", MAX_ASSIGNEES)
    : [];
  const blockers = has(body, "blockedBy")
    ? input.idList(body.blockedBy, "blockedBy", MAX_BLOCKERS)
    : [];
  if (isPrivate) {
    if (listId) throw fail("A private task does not belong to a list");
    if (assignees.some((userId) => userId !== ctx.userId))
      throw fail("A private task cannot be assigned to others");
  }

  const { row, notifications } = await prisma.$transaction(async (tx) => {
    await shared.lockUnit(tx, societyId);
    await shared.ensureStatuses(tx, societyId);
    const status = statusId
      ? await statusOf(tx, societyId, statusId)
      : await tx.taskStatusDef.findFirst({
          where: { societyId, category: "open" },
          orderBy: [{ position: "asc" }, { id: "asc" }],
        });
    const draft = { id: null, societyId, isPrivate };
    const parent = await checkParent(tx, ctx, draft, parentId);
    const list = parent ? parent.listId : listId;
    await checkList(tx, societyId, list);
    const people = isPrivate ? [ctx.userId] : assignees;
    if (!isPrivate) await checkAssignees(tx, societyId, people);
    await checkBlockers(tx, ctx, draft, blockers);

    const created = await tx.task.create({
      data: {
        ...data,
        societyId,
        isPrivate,
        listId: list,
        parentId: parent?.id ?? null,
        statusId: status.id,
        position: await shared.endOfColumn(tx, societyId, status.id),
        completedAt: status.category === "done" ? new Date() : null,
        createdById: ctx.userId,
        assignees: { create: people.map((userId) => ({ userId })) },
        blockedBy: { create: blockers.map((blockerId) => ({ blockerId })) },
      },
      include: shared.CARD_INCLUDE,
    });
    await shared.record(tx, ctx, created.id, ["created the task"]);
    if (parent)
      await shared.record(tx, ctx, parent.id, [
        `added the subtask "${created.title}"`,
      ]);
    await shared.audit(tx, ctx, "task_created", created, "POST");
    return {
      row: created,
      notifications: await notices.assigned(tx, ctx, created, people),
    };
  });
  deliver(io, notifications);
  return shared.taskToApi(row);
}

const day = (value) => value.toISOString().slice(0, 10);

/** Changes a task. Assignees who did not create it may only move it between statuses. */
async function updateTask(user, taskId, body, io) {
  const ctx = await contextFor(user);
  const data = plainFields(body);
  const want = {
    statusId: has(body, "statusId")
      ? input.id(body.statusId, "statusId")
      : undefined,
    listId: has(body, "listId")
      ? input.optionalId(body.listId, "listId")
      : undefined,
    parentId: has(body, "parentId")
      ? input.optionalId(body.parentId, "parentId")
      : undefined,
    beforeId: has(body, "beforeId")
      ? input.optionalId(body.beforeId, "beforeId")
      : undefined,
    assignees: has(body, "assignees")
      ? input.idList(body.assignees, "assignees", MAX_ASSIGNEES)
      : undefined,
    blockedBy: has(body, "blockedBy")
      ? input.idList(body.blockedBy, "blockedBy", MAX_BLOCKERS)
      : undefined,
    isPrivate: has(body, "isPrivate")
      ? input.bool(body.isPrivate, "isPrivate")
      : undefined,
  };
  const needsEdit =
    Object.keys(data).length > 0 ||
    ["listId", "parentId", "assignees", "blockedBy", "isPrivate"].some(
      (key) => want[key] !== undefined,
    );

  const { row, notifications } = await shared.withTask(
    ctx,
    taskId,
    needsEdit ? "edit" : "contribute",
    async (tx, loaded) => {
      const before = await tx.task.findUnique({
        where: { id: loaded.id },
        include: shared.CARD_INCLUDE,
      });
      const changes = { ...data };
      const lines = [];
      const isPrivate = want.isPrivate ?? before.isPrivate;

      if (isPrivate !== before.isPrivate) {
        if (isPrivate) throw fail("A shared task cannot be made private");
        if (!ctx.can("create", before.societyId))
          throw forbidden("You cannot add tasks to this unit");
        if (before.parentId || before.subtasks.length)
          throw fail("Separate its subtasks before sharing this task");
        if (
          before.blockedBy.length ||
          (await tx.taskBlocker.count({ where: { blockerId: before.id } }))
        )
          throw fail("Remove its blockers before sharing this task");
        changes.isPrivate = false;
        lines.push("shared it with the unit");
      }
      const next = { ...before, isPrivate };

      if (changes.title !== undefined && changes.title !== before.title)
        lines.push(`renamed it to "${changes.title}"`);
      if (
        changes.description !== undefined &&
        changes.description !== before.description
      )
        lines.push("changed the description");
      if (changes.priority && changes.priority !== before.priority)
        lines.push(`set the priority to ${changes.priority.toLowerCase()}`);
      if (
        changes.dueDate !== undefined &&
        changes.dueDate?.getTime() !== before.dueDate?.getTime()
      )
        lines.push(
          changes.dueDate
            ? `set the due date to ${day(changes.dueDate)}`
            : "cleared the due date",
        );

      if (want.parentId !== undefined && want.parentId !== before.parentId) {
        if (want.parentId && before.subtasks.length)
          throw fail("A task with subtasks cannot become a subtask");
        const parent = await checkParent(tx, ctx, next, want.parentId);
        changes.parentId = parent?.id ?? null;
        if (parent) changes.listId = parent.listId;
        lines.push(parent ? "made it a subtask" : "made it a task of its own");
      }
      if (
        want.listId !== undefined &&
        want.listId !== before.listId &&
        changes.listId === undefined
      ) {
        const parentId =
          changes.parentId !== undefined ? changes.parentId : before.parentId;
        if (parentId) throw fail("A subtask stays in its parent's list");
        if (isPrivate && want.listId)
          throw fail("A private task does not belong to a list");
        await checkList(tx, before.societyId, want.listId);
        changes.listId = want.listId;
        lines.push("moved it to another list");
      }

      let added = [];
      if (want.assignees !== undefined) {
        const current = before.assignees.map((a) => a.userId);
        if (isPrivate && want.assignees.some((u) => u !== ctx.userId))
          throw fail("A private task cannot be assigned to others");
        added = want.assignees.filter((u) => !current.includes(u));
        const removed = current.filter((u) => !want.assignees.includes(u));
        if (!isPrivate) await checkAssignees(tx, before.societyId, added);
        if (removed.length)
          await tx.taskAssignee.deleteMany({
            where: { taskId: before.id, userId: { in: removed } },
          });
        if (added.length)
          await tx.taskAssignee.createMany({
            data: added.map((userId) => ({ taskId: before.id, userId })),
          });
        if (added.length || removed.length) {
          const people = await tx.user.findMany({
            where: { id: { in: [...added, ...removed] } },
            select: { id: true, name: true },
          });
          const named = (ids) =>
            people
              .filter((p) => ids.includes(p.id))
              .map((p) => p.name)
              .join(", ");
          if (added.length) lines.push(`assigned ${named(added)}`);
          if (removed.length) lines.push(`unassigned ${named(removed)}`);
        }
      }

      if (want.blockedBy !== undefined) {
        const current = before.blockedBy.map((b) => b.blockerId);
        const same =
          current.length === want.blockedBy.length &&
          want.blockedBy.every((b) => current.includes(b));
        if (!same) {
          await checkBlockers(tx, ctx, next, want.blockedBy);
          await tx.taskBlocker.deleteMany({ where: { taskId: before.id } });
          if (want.blockedBy.length)
            await tx.taskBlocker.createMany({
              data: want.blockedBy.map((blockerId) => ({
                taskId: before.id,
                blockerId,
              })),
            });
          lines.push("changed what it is waiting on");
        }
      }

      let finished = false;
      const statusId = want.statusId ?? before.statusId;
      if (statusId !== before.statusId) {
        const status = await statusOf(tx, before.societyId, statusId);
        changes.statusId = status.id;
        changes.position = await shared.endOfColumn(
          tx,
          before.societyId,
          status.id,
        );
        finished =
          status.category === "done" && before.status.category !== "done";
        if (finished) changes.completedAt = new Date();
        else if (status.category !== "done") changes.completedAt = null;
        lines.push(`moved it to ${status.name}`);
      }

      if (Object.keys(changes).length || lines.length)
        await tx.task.update({
          where: { id: before.id },
          data: { ...changes, updatedAt: new Date() },
        });
      // A subtask follows its parent from list to list.
      if (changes.listId !== undefined)
        await tx.task.updateMany({
          where: { parentId: before.id },
          data: { listId: changes.listId },
        });
      if (want.beforeId !== undefined && want.beforeId !== before.id)
        await placeBefore(tx, before, statusId, want.beforeId);

      await shared.record(tx, ctx, before.id, lines);
      const after = await tx.task.findUnique({
        where: { id: before.id },
        include: shared.CARD_INCLUDE,
      });
      if (lines.length)
        await shared.audit(tx, ctx, "task_updated", after, "PATCH");
      const notifications = [
        ...(await notices.assigned(tx, ctx, after, added)),
        ...(finished
          ? await notices.completed(
              tx,
              ctx,
              after,
              [
                after.createdById,
                ...after.assignees.map((a) => a.userId),
              ].filter((u) => u && !added.includes(u)),
            )
          : []),
      ];
      return { row: after, notifications };
    },
  );
  deliver(io, notifications);
  return shared.taskToApi(row);
}

/**
 * Deletes a task with its subtasks, then the files they held. A subtask the caller could not
 * delete on its own stays, as a task of its own.
 */
async function deleteTask(user, taskId) {
  const ctx = await contextFor(user);
  const blobs = await shared.withTask(
    ctx,
    taskId,
    "delete",
    async (tx, task) => {
      const subtasks = await tx.task.findMany({
        where: { parentId: task.id },
        include: { assignees: true },
      });
      const kept = subtasks
        .filter((child) => !abilities(ctx, child).delete)
        .map((child) => child.id);
      if (kept.length) {
        await tx.task.updateMany({
          where: { id: { in: kept } },
          data: { parentId: null },
        });
        for (const id of kept)
          await shared.record(tx, ctx, id, [
            `deleted its parent task "${task.title}"`,
          ]);
      }
      const files = await tx.taskAttachment.findMany({
        where: {
          OR: [{ taskId: task.id }, { task: { parentId: task.id } }],
        },
        select: { blobName: true },
      });
      await tx.task.delete({ where: { id: task.id } });
      await shared.audit(tx, ctx, "task_deleted", task, "DELETE");
      return files.map((f) => f.blobName);
    },
  );
  await removeBlobs(blobs);
}

/** One task with everything on it, and what the caller may do with it. */
async function getTask(user, taskId) {
  const ctx = await contextFor(user);
  await shared.loadTask(prisma, ctx, taskId);
  const person = { select: { id: true, name: true } };
  const row = await prisma.task.findUnique({
    where: { id: taskId },
    include: {
      ...shared.CARD_INCLUDE,
      checklist: { orderBy: [{ position: "asc" }, { id: "asc" }] },
    },
  });
  if (!row) throw shared.notFound();
  const [subtasks, comments, activity, attachments, blockers, parent, creator] =
    await Promise.all([
      prisma.task.findMany({
        where: { parentId: taskId },
        include: shared.CARD_INCLUDE,
        orderBy: ORDER,
      }),
      prisma.taskComment.findMany({
        where: { taskId },
        include: { author: person },
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      }),
      prisma.taskActivity.findMany({
        where: { taskId },
        include: { actor: person },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: 100,
      }),
      prisma.taskAttachment.findMany({
        where: { taskId },
        include: { uploadedBy: person },
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      }),
      prisma.task.findMany({
        where: { id: { in: row.blockedBy.map((b) => b.blockerId) } },
        include: { status: { select: { name: true, category: true } } },
      }),
      row.parentId
        ? prisma.task.findUnique({
            where: { id: row.parentId },
            select: { id: true, title: true },
          })
        : null,
      row.createdById
        ? prisma.user.findUnique({ where: { id: row.createdById }, ...person })
        : null,
    ]);
  const can = abilities(ctx, row);
  return {
    ...shared.taskToApi(row),
    creator,
    parent,
    checklist: row.checklist,
    subtasks: subtasks.map(shared.taskToApi),
    blockers: blockers.map((b) => ({
      id: b.id,
      title: b.title,
      status: b.status,
    })),
    comments: comments.map((c) => ({
      ...c,
      canDelete: c.authorId === ctx.userId || can.delete,
    })),
    activity,
    attachments: attachments.map(({ blobName, ...file }) => ({
      ...file,
      canDelete: file.uploadedById === ctx.userId || can.delete,
    })),
    can: {
      ...can,
      share: row.isPrivate && ctx.can("create", row.societyId),
    },
  };
}

module.exports = {
  LIST_LIMIT,
  listTasks,
  myTasks,
  getTask,
  createTask,
  updateTask,
  deleteTask,
};
