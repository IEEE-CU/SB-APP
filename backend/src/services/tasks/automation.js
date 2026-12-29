"use strict";

// Tasks the app creates for a unit: from a template, every month on a schedule, and when
// an event is marked completed.

const { prisma } = require("../../config/prisma");
const { ServiceError } = require("../serviceError");
const {
  notify,
  deliver,
  holders,
  withHubAccess,
  quoted,
} = require("../notifications");
const { startOfToday } = require("../../utils/branchDay");
const { forbidden, contextFor } = require("./access");
const input = require("./input");
const shared = require("./shared");
const { TEMPLATES } = require("./templates");

const DAY_MS = 24 * 3600 * 1000;
const MAX_SCHEDULES = 20;
const { fail, has } = input;

// Who a step goes to. The second list stands in when nobody holds the first.
const ROLES = {
  chair: [["society_chair", "sb_chair"]],
  secretary: [
    ["society_secretary", "sb_secretary"],
    ["society_joint_secretary", "sb_joint_secretary"],
  ],
  treasurer: [["society_treasurer", "sb_treasurer"]],
  webmaster: [
    ["society_webmaster", "sb_webmaster"],
    ["society_junior_webmaster", "sb_junior_webmaster"],
  ],
};
const POSITIONS = ["", ...Object.keys(ROLES)];

/** The people in the unit who hold `position` today and can see its tasks. */
async function peopleIn(tx, societyId, position) {
  for (const names of ROLES[position] || []) {
    const ids = await holders(tx, {
      societyId,
      role: { name: { in: names } },
    });
    const allowed = await withHubAccess(tx, ids, societyId);
    if (allowed.length) return allowed;
  }
  return [];
}

/**
 * Creates one shared task inside the caller's transaction and tells its assignees. The
 * unit's lock must already be held. `actorId` is null when nobody asked for it just now.
 */
async function insertTask(
  tx,
  { actorId, note, assignees, checklist, ...fields },
) {
  const { societyId } = fields;
  const status = await tx.taskStatusDef.findFirst({
    where: { societyId, category: "open" },
    orderBy: [{ position: "asc" }, { id: "asc" }],
  });
  const task = await tx.task.create({
    data: {
      ...fields,
      isPrivate: false,
      statusId: status.id,
      position: await shared.endOfColumn(tx, societyId, status.id),
      assignees: { create: assignees.map((userId) => ({ userId })) },
      checklist: {
        create: (checklist || []).map((text, position) => ({ text, position })),
      },
    },
    include: shared.CARD_INCLUDE,
  });
  const actor = { userId: actorId };
  await shared.record(tx, actor, task.id, [note]);
  await shared.audit(tx, actor, "task_created", task, "POST");
  const notifications = await notify(tx, {
    recipients: assignees,
    actorId,
    type: "assignment",
    title: "Task assigned to you",
    message: `${quoted(task.title)} is yours to do`,
    link: `/tasks?task=${task.id}`,
    societyId,
  });
  return { task, notifications };
}

async function prepareUnit(tx, societyId) {
  await shared.lockUnit(tx, societyId);
  await shared.ensureStatuses(tx, societyId);
}

/** True the first time `key` is claimed; the claim is undone if the transaction fails. */
async function claim(tx, key) {
  const { count } = await tx.automationRun.createMany({
    data: [{ key }],
    skipDuplicates: true,
  });
  return count === 1;
}

// ───────────── templates ─────────────

const listTemplates = () =>
  Object.entries(TEMPLATES).map(([key, t]) => ({
    key,
    name: t.name,
    description: t.description,
    nameLabel: t.nameLabel,
    nameRequired: t.nameRequired,
    dateLabel: t.dateLabel,
    steps: t.steps.map(({ title, position, days }) => ({
      title,
      position,
      days,
    })),
  }));

const monthName = (date) =>
  date.toLocaleDateString("en-GB", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });

/** A main task with one subtask per step, dated around the chosen day. */
async function useTemplate(user, key, body, io) {
  const ctx = await contextFor(user);
  if (!Object.hasOwn(TEMPLATES, key))
    throw new ServiceError(404, "Template not found");
  const template = TEMPLATES[key];
  const societyId = input.id(body.societyId, "societyId");
  if (!ctx.can("create", societyId))
    throw forbidden("You cannot add tasks to this unit");
  const date = input.date(body.date ?? null, "date");
  if (!date) throw fail("Choose a date");
  const day = new Date(`${date.toISOString().slice(0, 10)}T00:00:00.000Z`);
  const today = startOfToday();
  if (day < today) throw fail("Choose today or a later date");
  const name = has(body, "name")
    ? input.text(body.name, "name", 120, { required: template.nameRequired })
    : "";
  if (template.nameRequired && !name) throw fail("name is required");
  const listId = has(body, "listId")
    ? input.optionalId(body.listId, "listId")
    : null;
  const title = template.title(name, monthName(day));

  const { row, notifications } = await prisma.$transaction(async (tx) => {
    if (
      !(await tx.society.findUnique({
        where: { id: societyId },
        select: { id: true },
      }))
    )
      throw new ServiceError(404, "Society not found.");
    await prepareUnit(tx, societyId);
    if (listId) {
      const list = await tx.taskList.findUnique({ where: { id: listId } });
      if (!list || list.societyId !== societyId)
        throw fail("listId must be a list of this unit");
    }
    const people = new Map();
    const holding = async (position) => {
      if (!people.has(position))
        people.set(position, await peopleIn(tx, societyId, position));
      return people.get(position);
    };
    const common = { societyId, listId, createdById: ctx.userId };
    const sent = [];
    const add = async (fields) => {
      const made = await insertTask(tx, {
        ...common,
        actorId: ctx.userId,
        ...fields,
      });
      sent.push(...made.notifications);
      return made.task;
    };
    const parent = await add({
      title,
      description: template.description,
      dueDate: day,
      assignees: await holding(template.owner),
      checklist: template.checklist,
      note: `created it from the "${template.name}" template`,
    });
    for (const step of template.steps) {
      const due = new Date(day.getTime() + step.days * DAY_MS);
      await add({
        title: step.title,
        parentId: parent.id,
        dueDate: due < today ? today : due,
        assignees: await holding(step.position),
        note: "created the task",
      });
    }
    const full = await tx.task.findUnique({
      where: { id: parent.id },
      include: shared.CARD_INCLUDE,
    });
    return { row: full, notifications: sent };
  });
  deliver(io, notifications);
  return shared.taskToApi(row);
}

// ───────────── monthly repeats ─────────────

const toApi = ({ createdById, ...schedule }) => schedule;

/** Creates this month's task for a schedule, unless this month was already dealt with. */
async function runOnce(tx, schedule, now, { skipIfPast = false } = {}) {
  const today = startOfToday(now);
  const month = today.toISOString().slice(0, 7);
  if (!(await claim(tx, `schedule:${schedule.id}:${month}`))) return [];
  // Turned on after this month's day: it starts next month, not already overdue.
  if (skipIfPast && today.getUTCDate() > schedule.dueDay) return [];
  const { societyId } = schedule;
  const dueDate = new Date(
    Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), schedule.dueDay),
  );
  const { notifications } = await insertTask(tx, {
    societyId,
    title: `${schedule.title}, ${monthName(today)}`,
    dueDate,
    // No owner: whoever set up the repeat may no longer hold that position, and a
    // task's creator may always edit and delete it.
    createdById: null,
    actorId: null,
    assignees: await peopleIn(tx, societyId, schedule.position),
    note: "created automatically by a monthly repeat",
  });
  return notifications;
}

function manage(ctx, societyId) {
  if (!ctx.can("edit", societyId))
    throw forbidden("You cannot change this unit's task setup");
}

function scheduleFields(body) {
  const data = {};
  if (has(body, "title"))
    data.title = input.text(body.title, "title", 150, { required: true });
  if (has(body, "dueDay")) {
    const { dueDay } = body;
    if (!Number.isInteger(dueDay) || dueDay < 1 || dueDay > 28)
      throw fail("dueDay must be a day from 1 to 28");
    data.dueDay = dueDay;
  }
  if (has(body, "position"))
    data.position = input.oneOf(body.position, "position", POSITIONS);
  if (has(body, "active")) data.active = input.bool(body.active, "active");
  return data;
}

async function refuseSameTitle(tx, societyId, title, exceptId) {
  const clash = await tx.taskSchedule.findFirst({
    where: {
      societyId,
      title: { equals: title, mode: "insensitive" },
      ...(exceptId ? { id: { not: exceptId } } : {}),
    },
    select: { id: true },
  });
  if (clash) throw new ServiceError(409, "A repeat with that name exists");
}

async function listSchedules(user, query) {
  const ctx = await contextFor(user);
  const societyId = input.id(query.societyId, "societyId");
  manage(ctx, societyId);
  const rows = await prisma.taskSchedule.findMany({
    where: { societyId },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  });
  return rows.map(toApi);
}

async function createSchedule(user, body, io, now = new Date()) {
  const ctx = await contextFor(user);
  const societyId = input.id(body.societyId, "societyId");
  manage(ctx, societyId);
  const data = scheduleFields(body);
  if (data.title === undefined) throw fail("title is required");
  if (data.dueDay === undefined) throw fail("dueDay is required");
  const { row, notifications } = await prisma.$transaction(async (tx) => {
    if (
      !(await tx.society.findUnique({
        where: { id: societyId },
        select: { id: true },
      }))
    )
      throw new ServiceError(404, "Society not found.");
    await prepareUnit(tx, societyId);
    if (
      (await tx.taskSchedule.count({ where: { societyId } })) >= MAX_SCHEDULES
    )
      throw fail(`A unit can have at most ${MAX_SCHEDULES} repeats`);
    await refuseSameTitle(tx, societyId, data.title);
    const created = await tx.taskSchedule.create({
      data: { ...data, societyId, createdById: ctx.userId },
    });
    return {
      row: created,
      notifications: created.active
        ? await runOnce(tx, created, now, { skipIfPast: true })
        : [],
    };
  });
  deliver(io, notifications);
  return toApi(row);
}

/** The schedule, after checking that the caller manages its unit. */
async function managed(ctx, scheduleId) {
  const row = await prisma.taskSchedule.findUnique({
    where: { id: scheduleId },
  });
  if (!row || !ctx.canRead(row.societyId)) throw shared.notFound("Repeat");
  manage(ctx, row.societyId);
  return row;
}

async function updateSchedule(user, scheduleId, body, io, now = new Date()) {
  const ctx = await contextFor(user);
  const { societyId } = await managed(ctx, scheduleId);
  const data = scheduleFields(body);
  const { row, notifications } = await prisma.$transaction(async (tx) => {
    await prepareUnit(tx, societyId);
    const before = await tx.taskSchedule.findUnique({
      where: { id: scheduleId },
    });
    if (!before) throw shared.notFound("Repeat");
    if (data.title)
      await refuseSameTitle(tx, societyId, data.title, scheduleId);
    const updated = await tx.taskSchedule.update({
      where: { id: scheduleId },
      data,
    });
    return {
      row: updated,
      notifications:
        updated.active && !before.active
          ? await runOnce(tx, updated, now, { skipIfPast: true })
          : [],
    };
  });
  deliver(io, notifications);
  return toApi(row);
}

/** The repeat goes; the tasks it already created stay. */
async function removeSchedule(user, scheduleId) {
  const ctx = await contextFor(user);
  const { societyId } = await managed(ctx, scheduleId);
  // Under the unit's lock, so a run in progress cannot add a task after this returns.
  await prisma.$transaction(async (tx) => {
    await shared.lockUnit(tx, societyId);
    await tx.taskSchedule.deleteMany({ where: { id: scheduleId } });
  });
}

/** server.js runs this every hour. Returns how many schedules failed. */
async function runSchedules({ io, db = prisma, now = new Date() } = {}) {
  const due = await db.taskSchedule.findMany({
    where: { active: true, society: { isActive: true } },
  });
  let failed = 0;
  for (const { id, societyId } of due) {
    try {
      const notifications = await db.$transaction(async (tx) => {
        await prepareUnit(tx, societyId);
        // Read under the lock: it may have been paused or deleted a moment ago.
        const schedule = await tx.taskSchedule.findUnique({ where: { id } });
        return schedule?.active ? runOnce(tx, schedule, now) : [];
      });
      deliver(io, notifications);
    } catch (error) {
      failed += 1;
      console.error(`Repeat ${id} failed:`, error.message);
    }
  }
  return failed;
}

// ───────────── automations ─────────────

/**
 * An event marked completed gives the unit's secretary a week to report on it. Runs in the
 * event's own transaction; marking it completed a second time creates nothing.
 */
async function onEventCompleted(tx, userId, event) {
  if (!(await claim(tx, `event-report:${event.id}`))) return [];
  const { societyId } = event;
  await prepareUnit(tx, societyId);
  const list = await tx.taskList.findFirst({
    where: { societyId, eventId: event.id },
    orderBy: [{ position: "asc" }, { id: "asc" }],
  });
  const { notifications } = await insertTask(tx, {
    societyId,
    listId: list?.id ?? null,
    title: `Write the report for ${event.title}`.slice(0, 200),
    description: "Created because the event was marked completed.",
    dueDate: new Date(startOfToday().getTime() + 7 * DAY_MS),
    createdById: userId,
    actorId: userId,
    assignees: await peopleIn(tx, societyId, "secretary"),
    note: "marked the event completed, which created this task",
  });
  return notifications;
}

module.exports = {
  POSITIONS,
  listTemplates,
  useTemplate,
  listSchedules,
  createSchedule,
  updateSchedule,
  removeSchedule,
  runSchedules,
  onEventCompleted,
};
