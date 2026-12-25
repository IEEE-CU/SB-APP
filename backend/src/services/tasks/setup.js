"use strict";

// How a unit organises its tasks: its lists and its statuses. Also what a screen needs
// before it can show or create anything.

const { prisma } = require("../../config/prisma");
const { ServiceError } = require("../serviceError");
const { withHubAccess, holders } = require("../notifications");
const { forbidden, noUnitAccess, contextFor } = require("./access");
const input = require("./input");
const shared = require("./shared");

const MAX_LISTS = 100;
const MAX_STATUSES = 20;
const { fail, has } = input;

const STATUS_ORDER = [{ position: "asc" }, { name: "asc" }, { id: "asc" }];

/** The people who may be given a task of this unit. */
async function membersOf(societyId) {
  const ids = await holders(prisma, {
    OR: [
      { societyId },
      { role: { scope: { in: ["student_branch", "global"] } } },
      { role: { level: "super_admin" } },
    ],
  });
  const allowed = await withHubAccess(prisma, ids, societyId);
  return prisma.user.findMany({
    where: { id: { in: allowed } },
    select: { id: true, name: true },
    orderBy: [{ name: "asc" }, { id: "asc" }],
  });
}

/**
 * The units the caller can work in; with `societyId`, also its members, projects and events.
 * Statuses and lists cover that unit, or every visible unit without one.
 */
async function meta(user, query) {
  const ctx = await contextFor(user);
  const wanted =
    typeof query.societyId === "string" && query.societyId
      ? input.id(query.societyId, "societyId")
      : null;

  const own = [ctx.unit, ctx.homeSocietyId].filter(Boolean);
  const societies = await prisma.society.findMany({
    where: ctx.readsAll ? {} : { id: { in: own } },
    select: { id: true, name: true, shortName: true },
    orderBy: [{ name: "asc" }, { id: "asc" }],
  });
  const units = societies
    .filter((s) => ctx.canRead(s.id) || s.id === ctx.homeSocietyId)
    .map((s) => ({
      ...s,
      canView: ctx.canRead(s.id),
      canCreate: ctx.can("create", s.id),
      canManage: ctx.can("edit", s.id),
    }));
  if (wanted && !units.some((u) => u.id === wanted)) throw noUnitAccess();

  const ids = wanted ? [wanted] : units.map((u) => u.id);
  for (const societyId of ids) await shared.ensureStatuses(prisma, societyId);
  const readable = ids.filter((id) => ctx.canRead(id));

  const [statuses, lists, members, projects, events] = await Promise.all([
    prisma.taskStatusDef.findMany({
      where: { societyId: { in: ids } },
      orderBy: STATUS_ORDER,
    }),
    prisma.taskList.findMany({
      where: { societyId: { in: readable } },
      include: {
        project: { select: { id: true, title: true } },
        event: { select: { id: true, title: true } },
      },
      orderBy: [{ position: "asc" }, { name: "asc" }, { id: "asc" }],
    }),
    wanted && ctx.canRead(wanted) ? membersOf(wanted) : [],
    wanted && ctx.can("edit", wanted)
      ? prisma.project.findMany({
          where: { societyId: wanted },
          select: { id: true, title: true },
          orderBy: { title: "asc" },
          take: 500,
        })
      : [],
    wanted && ctx.can("edit", wanted)
      ? prisma.event.findMany({
          where: { societyId: wanted },
          select: { id: true, title: true },
          orderBy: { date: "desc" },
          take: 500,
        })
      : [],
  ]);
  return {
    userId: ctx.userId,
    unitId: ctx.unit || ctx.homeSocietyId,
    units,
    statuses,
    lists,
    members,
    projects,
    events,
  };
}

function manage(ctx, societyId) {
  if (!ctx.can("edit", societyId))
    throw forbidden("You cannot change this unit's task setup");
}

/** Runs `work(tx)` under the unit's task lock. */
const inUnit = (societyId, work) =>
  prisma.$transaction(async (tx) => {
    await shared.lockUnit(tx, societyId);
    return work(tx);
  });

async function unitFrom(ctx, body) {
  const societyId = input.id(body.societyId, "societyId");
  manage(ctx, societyId);
  if (
    !(await prisma.society.findUnique({
      where: { id: societyId },
      select: { id: true },
    }))
  )
    throw new ServiceError(404, "Society not found.");
  return societyId;
}

/** A project or event a list is for: it must belong to the list's unit. */
async function linkOf(tx, societyId, body) {
  const data = {};
  for (const [field, model] of [
    ["projectId", "project"],
    ["eventId", "event"],
  ]) {
    if (!has(body, field)) continue;
    const value = input.optionalId(body[field], field);
    if (value) {
      const found = await tx[model].findUnique({
        where: { id: value },
        select: { societyId: true },
      });
      if (!found || found.societyId !== societyId)
        throw fail(`${field} must belong to this unit`);
    }
    data[field] = value;
  }
  return data;
}

async function createList(user, body) {
  const ctx = await contextFor(user);
  const societyId = await unitFrom(ctx, body);
  const name = input.text(body.name, "name", 80, { required: true });
  return inUnit(societyId, async (tx) => {
    const found = await tx.taskList.aggregate({
      where: { societyId },
      _count: true,
      _max: { position: true },
    });
    if (found._count >= MAX_LISTS)
      throw fail(`A unit can have at most ${MAX_LISTS} lists`);
    await refuseSameName(tx, societyId, name, null, "taskList", "list");
    return tx.taskList.create({
      data: {
        societyId,
        name,
        position: (found._max.position ?? -1) + 1,
        ...(await linkOf(tx, societyId, body)),
      },
    });
  });
}

/** The row, after checking that the caller manages its unit. */
async function managed(ctx, model, id, what) {
  const row = await prisma[model].findUnique({ where: { id } });
  if (!row || !ctx.canRead(row.societyId)) throw shared.notFound(what);
  manage(ctx, row.societyId);
  return row;
}

async function updateList(user, listId, body) {
  const ctx = await contextFor(user);
  const list = await managed(ctx, "taskList", listId, "List");
  const data = {};
  if (has(body, "name"))
    data.name = input.text(body.name, "name", 80, { required: true });
  return inUnit(list.societyId, async (tx) => {
    if (data.name)
      await refuseSameName(
        tx,
        list.societyId,
        data.name,
        list.id,
        "taskList",
        "list",
      );
    return tx.taskList.update({
      where: { id: list.id },
      data: { ...data, ...(await linkOf(tx, list.societyId, body)) },
    });
  });
}

/** The list goes; its tasks stay, in no list. */
async function removeList(user, listId) {
  const ctx = await contextFor(user);
  const list = await managed(ctx, "taskList", listId, "List");
  await inUnit(list.societyId, (tx) =>
    tx.taskList.delete({ where: { id: list.id } }),
  );
}

async function refuseSameName(
  tx,
  societyId,
  name,
  exceptId,
  model = "taskStatusDef",
  what = "status",
) {
  const clash = await tx[model].findFirst({
    where: {
      societyId,
      name: { equals: name, mode: "insensitive" },
      ...(exceptId ? { id: { not: exceptId } } : {}),
    },
    select: { id: true },
  });
  if (clash) throw new ServiceError(409, `A ${what} with that name exists`);
}

/** A unit always keeps somewhere to start work and somewhere to finish it. */
async function keepBothEnds(tx, societyId) {
  for (const category of ["open", "done"]) {
    if (!(await tx.taskStatusDef.count({ where: { societyId, category } })))
      throw fail("A unit needs at least one open and one done status");
  }
}

async function createStatus(user, body) {
  const ctx = await contextFor(user);
  const societyId = await unitFrom(ctx, body);
  const name = input.text(body.name, "name", 40, { required: true });
  const color = has(body, "color") ? input.color(body.color) : undefined;
  const category = has(body, "category")
    ? input.oneOf(body.category, "category", input.CATEGORIES)
    : "open";
  return inUnit(societyId, async (tx) => {
    await shared.ensureStatuses(tx, societyId);
    const found = await tx.taskStatusDef.aggregate({
      where: { societyId },
      _count: true,
      _max: { position: true },
    });
    if (found._count >= MAX_STATUSES)
      throw fail(`A unit can have at most ${MAX_STATUSES} statuses`);
    await refuseSameName(tx, societyId, name);
    return tx.taskStatusDef.create({
      data: {
        societyId,
        name,
        color,
        category,
        position: found._max.position + 1,
      },
    });
  });
}

/**
 * Managing a unit's statuses must not finish, cancel or reopen someone's private task, so
 * private tasks leave for another status that means what `from` meant.
 */
async function keepPrivate(tx, from) {
  const where = { statusId: from.id, isPrivate: true };
  if (!(await tx.task.count({ where }))) return;
  const same = await tx.taskStatusDef.findFirst({
    where: {
      societyId: from.societyId,
      category: from.category,
      id: { not: from.id },
    },
    orderBy: STATUS_ORDER,
  });
  if (!same)
    throw fail(
      from.category === "cancelled"
        ? "Add another Cancelled status first: private tasks use this one"
        : "A unit needs at least one open and one done status",
    );
  await tx.task.updateMany({ where, data: { statusId: same.id } });
}

/** Sets completedAt to match a column's category after it changes. */
async function restamp(tx, statusId, category) {
  if (category === "done")
    await tx.task.updateMany({
      where: { statusId, completedAt: null },
      data: { completedAt: new Date() },
    });
  else
    await tx.task.updateMany({
      where: { statusId },
      data: { completedAt: null },
    });
}

async function updateStatus(user, statusId, body) {
  const ctx = await contextFor(user);
  const status = await managed(ctx, "taskStatusDef", statusId, "Status");
  const data = {};
  if (has(body, "name"))
    data.name = input.text(body.name, "name", 40, { required: true });
  if (has(body, "color")) data.color = input.color(body.color);
  if (has(body, "category"))
    data.category = input.oneOf(body.category, "category", input.CATEGORIES);
  const move = has(body, "position") ? body.position : null;
  if (move !== null && (!Number.isInteger(move) || move < 0))
    throw fail("position must be a whole number");

  return inUnit(status.societyId, async (tx) => {
    // Read again under the lock: another change may have landed since the permission check.
    const current = await tx.taskStatusDef.findUnique({
      where: { id: status.id },
    });
    if (!current) throw shared.notFound("Status");
    if (data.name)
      await refuseSameName(tx, status.societyId, data.name, status.id);
    const updated = await tx.taskStatusDef.update({
      where: { id: status.id },
      data,
    });
    if (data.category && data.category !== current.category) {
      await keepBothEnds(tx, status.societyId);
      await keepPrivate(tx, current);
      await restamp(tx, status.id, data.category);
    }
    if (move !== null) {
      const rows = await tx.taskStatusDef.findMany({
        where: { societyId: status.societyId },
        orderBy: STATUS_ORDER,
        select: { id: true },
      });
      const order = rows.map((r) => r.id).filter((id) => id !== status.id);
      order.splice(move, 0, status.id);
      for (const [position, id] of order.entries())
        await tx.taskStatusDef.update({ where: { id }, data: { position } });
      updated.position = order.indexOf(status.id);
    }
    return updated;
  });
}

/** Removes a status, moving its tasks to another one of the same unit. */
async function removeStatus(user, statusId, query) {
  const ctx = await contextFor(user);
  const status = await managed(ctx, "taskStatusDef", statusId, "Status");
  const moveTo =
    typeof query.moveTo === "string" && query.moveTo
      ? input.id(query.moveTo, "moveTo")
      : null;
  await inUnit(status.societyId, async (tx) => {
    const used = await tx.task.count({ where: { statusId: status.id } });
    if (used) {
      if (!moveTo) throw fail("Choose a status to move its tasks to");
      const target = await tx.taskStatusDef.findUnique({
        where: { id: moveTo },
      });
      if (
        !target ||
        target.societyId !== status.societyId ||
        target.id === status.id
      )
        throw fail("moveTo must be another status of this unit");
      if (target.category !== status.category)
        await keepPrivate(
          tx,
          await tx.taskStatusDef.findUnique({ where: { id: status.id } }),
        );
      await restamp(tx, status.id, target.category);
      await tx.task.updateMany({
        where: { statusId: status.id },
        data: { statusId: target.id },
      });
    }
    await tx.taskStatusDef.delete({ where: { id: status.id } });
    await keepBothEnds(tx, status.societyId);
  });
}

module.exports = {
  meta,
  membersOf,
  createList,
  updateList,
  removeList,
  createStatus,
  updateStatus,
  removeStatus,
};
