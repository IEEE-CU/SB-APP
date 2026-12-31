"use strict";

/**
 * Officer handover at the end of a term, for one unit, as a single transaction: the outgoing
 * officers' appointments end, the incoming ones start, unfinished shared tasks move to the
 * successors, and the term record moves to the new academic year.
 *
 * Only the unit's faculty advisor or the super admin may see or do it. The advisor hands over
 * the unit's own positions; branch positions held in the unit are the super admin's.
 */

const { prisma } = require("../config/prisma");
const { isValidId } = require("../db/ids");
const { lockUsers, lockSocietyNoKeyUpdate } = require("../db/locks");
const { parseMoney } = require("../db/money");
const { resolvePermissions } = require("./resolvePermissions");
const { activeNow, notify } = require("./notifications");
const { logAudit } = require("./auditLogger");
const { ServiceError } = require("./serviceError");
const { currentTerm } = require("../utils/term");
const { lockUnit } = require("./tasks/shared");

const UNIT_POSITION = /^society_(?!faculty_advisor|member$)/;
const MAX_NOTES = 2000;

const fail = (status, message) => new ServiceError(status, message);

/** Whether `user` may hand this unit over, and which positions they control. */
async function authority(user, societyId) {
  if (!isValidId(societyId)) throw fail(400, "Invalid ID format");
  if (!user.isSuperAdmin) {
    const { role, scope } = await resolvePermissions(user.id);
    if (role !== "society_faculty_advisor" || scope.societyId !== societyId)
      throw fail(
        403,
        "Only the unit's faculty advisor or the super admin can hand over its officers",
      );
  }
  const society = await prisma.society.findUnique({
    where: { id: societyId },
    select: { id: true, name: true, budget: true, isActive: true },
  });
  if (!society) throw fail(404, "Society not found");
  const covers = (role) =>
    role.level === "office_bearer" &&
    (Boolean(user.isSuperAdmin) || UNIT_POSITION.test(role.name));
  return { society, covers };
}

/** "2026-2027" for the academic year that starts in `year`. */
const academicYearOf = (year) => `${year}-${year + 1}`;

const parseAcademicYear = (value) => {
  const match = typeof value === "string" && /^(\d{4})-(\d{4})$/.exec(value);
  if (!match || Number(match[2]) !== Number(match[1]) + 1)
    throw fail(400, "Academic year must look like 2026-2027");
  return Number(match[1]);
};

/** The same test as `activeNow`, for a row already read. */
const isRunning = (a, now = new Date()) =>
  a.status === "approved" &&
  a.termStart <= now &&
  (!a.termEnd || a.termEnd > now);

/**
 * The furthest year a handover may name: next year by the calendar, so that repeated
 * handovers cannot walk ahead. A term already stored further on can still be run again.
 */
const latestYear = (term) =>
  Math.max(currentTerm() + 1, term ? Number(term.academicYear.slice(0, 4)) : 0);

/** Appointments of the unit that are running or waiting for approval. */
const liveAppointments = (db, societyId) =>
  db.appointment.findMany({
    where: { societyId, status: { not: "ended" } },
    include: {
      role: true,
      user: { select: { id: true, name: true, email: true } },
    },
    orderBy: { createdAt: "asc" },
  });

/** Unfinished shared tasks of the unit that any of these people are assigned to. */
const openTasksOf = (db, societyId, userIds) =>
  db.task.findMany({
    where: {
      societyId,
      isPrivate: false,
      status: { category: "open" },
      assignees: { some: { userId: { in: userIds } } },
    },
    select: { id: true, assignees: { select: { userId: true } } },
  });

/** The unit's most recent term that is not archived. */
const openTerm = (db, societyId) =>
  db.societyTerm.findFirst({
    where: { societyId, status: { not: "ARCHIVED_TERM" } },
    orderBy: { academicYear: "desc" },
  });

const checklistDone = (term) =>
  term.reportsSubmitted && term.balanceReconciled && term.assetsTransferred;

/**
 * Who could be appointed: the unit's accounts, anyone who holds or has held a position in it,
 * and the accounts of its listed members. The super admin picks from every account.
 */
async function candidatesFor(user, societyId) {
  let where = {};
  if (!user.isSuperAdmin) {
    const roster = await prisma.societyMember.findMany({
      where: { societyId },
      select: { email: true },
    });
    where = {
      OR: [
        { societyId },
        { appointments: { some: { societyId } } },
        { email: { in: roster.map((m) => m.email.toLowerCase()) } },
      ],
    };
  }
  return prisma.user.findMany({
    where,
    select: { id: true, name: true, email: true },
    orderBy: [{ name: "asc" }, { id: "asc" }],
  });
}

/** What a handover would change, for the screen that asks for it. */
async function preview(user, societyId) {
  const { society, covers } = await authority(user, societyId);
  const officers = (await liveAppointments(prisma, societyId)).filter((a) =>
    covers(a.role),
  );
  const tasks = await openTasksOf(
    prisma,
    societyId,
    officers.map((a) => a.userId),
  );
  const roles = await prisma.role.findMany({
    where: { level: "office_bearer" },
    orderBy: { displayName: "asc" },
  });
  const term = await openTerm(prisma, societyId);
  const next = term ? Number(term.academicYear.slice(0, 4)) + 1 : currentTerm();

  return {
    society: { id: society.id, name: society.name },
    officers: officers.map((a) => ({
      userId: a.userId,
      name: a.user.name,
      role: a.role.name,
      position: a.role.displayName,
      pending: a.status === "pending",
      lapsed: a.status === "approved" && !isRunning(a),
      openTasks: tasks.filter((t) =>
        t.assignees.some((x) => x.userId === a.userId),
      ).length,
    })),
    positions: roles
      .filter(covers)
      // branch positions only where someone holds one here now
      .filter(
        (r) =>
          r.scope === "society" || officers.some((a) => a.role.name === r.name),
      )
      .map((r) => ({ role: r.name, position: r.displayName })),
    candidates: await candidatesFor(user, societyId),
    term: term
      ? {
          id: term.id,
          academicYear: term.academicYear,
          checklistDone: checklistDone(term),
        }
      : null,
    nextAcademicYear: academicYearOf(
      Math.min(Math.max(next, currentTerm()), latestYear(term)),
    ),
    // the unit's budget is the super admin's to set
    ...(user.isSuperAdmin ? { budget: Number(society.budget) } : {}),
  };
}

/** The request body reduced to what a handover uses, every value checked. */
function readRequest(body) {
  const src = body && typeof body === "object" ? body : {};
  const year = parseAcademicYear(src.academicYear);
  if (!Array.isArray(src.officers) || src.officers.length > 30)
    throw fail(400, "A list of incoming officers is required");
  const officers = src.officers.map((o) => {
    if (!o || typeof o.role !== "string" || !isValidId(o.userId))
      throw fail(400, "Every officer needs a position and a person");
    return { role: o.role, userId: o.userId };
  });
  const unique = (key) =>
    new Set(officers.map((o) => o[key])).size === officers.length;
  if (!unique("role")) throw fail(400, "Each position can be filled once");
  if (!unique("userId"))
    throw fail(400, "Each person can take one position in a unit");

  const notes = src.notes === undefined ? "" : src.notes;
  if (typeof notes !== "string" || notes.length > MAX_NOTES)
    throw fail(400, `Notes must be text of at most ${MAX_NOTES} characters`);
  let budget = null;
  if (src.budget !== undefined && src.budget !== "") {
    budget = parseMoney(src.budget);
    if (budget === null) throw fail(400, "Valid budget amount required");
  }
  return {
    year,
    academicYear: academicYearOf(year),
    officers,
    notes,
    budget,
    keepAsMembers: src.keepAsMembers !== false,
    acceptIncomplete: src.acceptIncomplete === true,
  };
}

/** Puts the successor on each unfinished task in place of the outgoing officer. */
async function moveTasks(tx, societyId, actorId, successorOf) {
  const tasks = await openTasksOf(tx, societyId, [...successorOf.keys()]);
  for (const task of tasks) {
    const before = task.assignees.map((a) => a.userId);
    const leaving = before.filter((id) => successorOf.has(id));
    const joining = [...new Set(leaving.map((id) => successorOf.get(id)))];
    await tx.taskAssignee.deleteMany({
      where: { taskId: task.id, userId: { in: leaving } },
    });
    await tx.taskAssignee.createMany({
      data: joining.map((userId) => ({ taskId: task.id, userId })),
      skipDuplicates: true,
    });
    await tx.taskActivity.create({
      data: {
        taskId: task.id,
        actorId,
        text: "moved this to the incoming officers",
      },
    });
  }
  return tasks.length;
}

/** The public list names a position without the unit: the unit is already in the heading. */
const listedAs = (role) => role.displayName.replace(/^Society /, "");

/**
 * The public office-bearer list gets the new officers. Anyone replaced within the same year
 * comes off that year's list; earlier years stay as history.
 */
async function updateRoster(tx, societyId, year, incoming, ended) {
  if (ended.length)
    await tx.officeBearer.deleteMany({
      where: {
        societyId,
        termYear: year,
        OR: ended.map((a) => ({
          email: a.user.email,
          position: listedAs(a.role),
        })),
      },
    });
  const existing = await tx.officeBearer.findMany({
    where: { societyId },
    select: { email: true, position: true, termYear: true, sortOrder: true },
  });
  let order = existing.reduce((max, o) => Math.max(max, o.sortOrder), -1);
  const listed = (row) =>
    existing.some(
      (o) =>
        o.termYear === year &&
        o.email === row.email &&
        o.position === row.position,
    );
  const rows = incoming
    .map(({ user, role }) => ({
      societyId,
      name: user.name,
      email: user.email,
      position: listedAs(role),
      termYear: year,
    }))
    .filter((row) => !listed(row))
    .map((row) => ({ ...row, sortOrder: ++order }));
  if (rows.length) await tx.officeBearer.createMany({ data: rows });
}

async function recordTerm(tx, society, request, incoming) {
  const { academicYear, budget, notes } = request;
  const holder = (name) =>
    incoming.find((o) => o.role.name === name)?.user.id || null;
  const people = {
    chairId: holder("society_chair"),
    treasurerId: holder("society_treasurer"),
  };
  // Earlier terms are finished; their balances and checklist stay as they were.
  await tx.societyTerm.updateMany({
    where: { societyId: society.id, academicYear: { lt: academicYear } },
    data: { status: "ARCHIVED_TERM" },
  });
  return tx.societyTerm.upsert({
    where: {
      societyId_academicYear: { societyId: society.id, academicYear },
    },
    update: {
      ...people,
      status: "OPEN",
      ...(budget === null ? {} : { allocatedBudget: budget }),
      ...(notes ? { handoverNotes: notes } : {}),
    },
    create: {
      societyId: society.id,
      academicYear,
      ...people,
      allocatedBudget: budget === null ? society.budget : budget,
      handoverNotes: notes,
    },
  });
}

/**
 * Does the handover. Returns what changed, the people whose access changed, and the
 * notifications to deliver once it is committed.
 */
async function handOver(user, societyId, body, meta = {}) {
  const { society, covers } = await authority(user, societyId);
  if (!society.isActive) throw fail(422, "This society is retired");
  const request = readRequest(body);
  if (request.budget !== null && !user.isSuperAdmin)
    throw fail(403, "Only the super admin can set the budget");

  const allowed = new Set(
    (await candidatesFor(user, societyId)).map((c) => c.id),
  );

  return prisma.$transaction(
    async (tx) => {
      // The unit's task lock first, as task writes take it, so no edit of an open task can
      // land between reading its assignees and moving them.
      await lockUnit(tx, societyId);
      // One handover of a unit at a time.
      await lockSocietyNoKeyUpdate(tx, societyId);

      // A term far ahead would block every later handover. Archived ones count: they are stored.
      const previous = await openTerm(tx, societyId);
      const newest = await tx.societyTerm.findFirst({
        where: { societyId },
        orderBy: { academicYear: "desc" },
        select: { academicYear: true },
      });
      if (request.year > latestYear(newest))
        throw fail(400, "That academic year is too far ahead");

      const roles = await tx.role.findMany({
        where: { name: { in: request.officers.map((o) => o.role) } },
      });
      const people = await tx.user.findMany({
        where: { id: { in: request.officers.map((o) => o.userId) } },
        select: { id: true, name: true, email: true },
      });
      const incoming = request.officers.map((o) => {
        const role = roles.find((r) => r.name === o.role);
        const person = people.find((p) => p.id === o.userId);
        if (!role || !covers(role))
          throw fail(403, "You cannot fill this position");
        if (role.scope !== "society" && !user.isSuperAdmin)
          throw fail(403, "You cannot fill this position");
        if (!person || (!user.isSuperAdmin && !allowed.has(person.id)))
          throw fail(404, "User not found");
        if (person.id === user.id && !user.isSuperAdmin)
          throw fail(403, "You cannot appoint yourself");
        return { role, user: person };
      });
      if (!incoming.some((o) => o.role.name === "society_chair"))
        throw fail(400, "The unit needs an incoming chair");

      if (
        previous &&
        previous.academicYear < request.academicYear &&
        !checklistDone(previous) &&
        !request.acceptIncomplete
      )
        throw fail(
          409,
          `The handover checklist for ${previous.academicYear} is not complete`,
        );
      const later = await tx.societyTerm.findFirst({
        where: { societyId, academicYear: { gt: request.academicYear } },
        select: { academicYear: true },
      });
      if (later)
        throw fail(409, `A later term (${later.academicYear}) already exists`);

      const incomingIds = incoming.map((o) => o.user.id);
      await lockUsers(tx, [
        user.id,
        ...incomingIds,
        ...(await liveAppointments(tx, societyId)).map((a) => a.userId),
      ]);
      // the check before the transaction may be out of date by now
      if (!user.isSuperAdmin) {
        const advising = await tx.appointment.findFirst({
          where: {
            AND: [
              activeNow(),
              {
                userId: user.id,
                societyId,
                role: { name: "society_faculty_advisor" },
              },
            ],
          },
          select: { id: true },
        });
        if (!advising)
          throw fail(403, "You are no longer this unit's faculty advisor");
      }
      const current = await tx.society.findUnique({
        where: { id: societyId },
        select: { id: true, name: true, budget: true, isActive: true },
      });
      if (!current.isActive) throw fail(422, "This society is retired");

      // read again now that nothing about these people can change under us
      const before = await liveAppointments(tx, societyId);

      // A position outside this handover would go on deciding what the person can do.
      const conflicting = before.find(
        (a) =>
          incomingIds.includes(a.userId) &&
          !covers(a.role) &&
          a.role.level !== "member" &&
          isRunning(a),
      );
      if (conflicting)
        throw fail(
          409,
          `${conflicting.user.name} already holds the position of ${conflicting.role.displayName} here`,
        );

      const held = before.filter((a) => covers(a.role));
      // Someone who stays in the same position keeps their appointment as it is. One clock
      // reading, so what is ended and what is started always agree.
      const decidedAt = new Date();
      const stays = (a) =>
        isRunning(a, decidedAt) &&
        incoming.some((o) => o.user.id === a.userId && o.role.id === a.roleId);
      const ending = [
        ...held.filter((a) => !stays(a)),
        // an incoming officer's plain membership here would shadow the new position
        ...before.filter(
          (a) => a.role.level === "member" && incomingIds.includes(a.userId),
        ),
      ];
      // what people are told: officer positions, not the memberships tidied away with them
      const positionsEnded = ending.filter((a) => covers(a.role)).length;
      if (ending.length)
        await tx.appointment.updateMany({
          where: { id: { in: ending.map((a) => a.id) } },
          data: { status: "ended", termEnd: new Date() },
        });
      const starting = incoming.filter(
        (o) => !held.some((a) => a.userId === o.user.id && stays(a)),
      );
      await tx.appointment.createMany({
        data: starting.map((o) => ({
          userId: o.user.id,
          roleId: o.role.id,
          societyId,
          status: "approved",
          proposedById: user.id,
          approvedById: user.id,
        })),
      });

      const leaving = [
        ...new Set(
          held
            .filter((a) => !incomingIds.includes(a.userId))
            .map((a) => a.userId),
        ),
      ];
      if (request.keepAsMembers && leaving.length) {
        const member = await tx.role.findUnique({
          where: { name: "society_member" },
        });
        const already = new Set(
          (
            await tx.appointment.findMany({
              where: { AND: [activeNow(), { societyId }] },
              select: { userId: true },
            })
          ).map((a) => a.userId),
        );
        const joining = leaving.filter(
          (id) =>
            !already.has(id) &&
            // a term that had already run out must not come back as membership
            held.some((a) => a.userId === id && isRunning(a)),
        );
        if (member && joining.length)
          await tx.appointment.createMany({
            data: joining.map((userId) => ({
              userId,
              roleId: member.id,
              societyId,
              status: "approved",
              proposedById: user.id,
              approvedById: user.id,
            })),
          });
      }

      // Same position first; a position left empty goes to the incoming chair. Someone who
      // is staying on in any position keeps their tasks.
      const chair = incoming.find((o) => o.role.name === "society_chair");
      const successorOf = new Map();
      for (const a of held) {
        if (a.status !== "approved" || incomingIds.includes(a.userId)) continue;
        const successor = incoming.find((o) => o.role.id === a.roleId) || chair;
        successorOf.set(a.userId, successor.user.id);
      }
      const movedTasks = await moveTasks(tx, societyId, user.id, successorOf);

      await updateRoster(
        tx,
        societyId,
        request.year,
        incoming,
        ending.filter((a) => covers(a.role)),
      );
      const term = await recordTerm(tx, current, request, incoming);

      await logAudit({
        tx,
        user: user.id,
        action: "officer_handover",
        module: "members",
        route: meta.route,
        method: meta.method,
        result: "allowed",
        reason: `Handed ${society.name} over for ${request.academicYear}: ${starting.length} started, ${positionsEnded} ended, ${movedTasks} tasks moved${request.budget === null ? "" : `, budget set to ${request.budget}`}`,
        ipAddress: meta.ip,
      });

      const notifications = [];
      for (const { user: person, role } of starting) {
        notifications.push(
          ...(await notify(tx, {
            recipients: [person.id],
            actorId: user.id,
            type: "appointment",
            title: "New position",
            message: `You were appointed ${role.displayName}, ${society.name}`,
            link: "/profile",
          })),
        );
      }
      notifications.push(
        ...(await notify(tx, {
          recipients: leaving,
          actorId: user.id,
          type: "appointment",
          title: "Position ended",
          message: `Your term as an officer of ${society.name} has ended`,
          link: "/profile",
        })),
      );

      return {
        summary: {
          academicYear: term.academicYear,
          started: starting.length,
          ended: positionsEnded,
          movedTasks,
        },
        affected: [
          ...new Set([...incomingIds, ...ending.map((a) => a.userId)]),
        ],
        notifications,
      };
    },
    { timeout: 30000 },
  );
}

module.exports = { preview, handOver };
