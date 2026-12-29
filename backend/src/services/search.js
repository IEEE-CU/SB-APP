"use strict";

const { prisma } = require("../config/prisma");
const { isGrantingLevel } = require("../middleware/rbac");
const { resolvePermissions } = require("./resolvePermissions");
const { societyFilter, NO_SOCIETY } = require("../utils/societyScope");
const { isValidId } = require("../db/ids");
const { contextFor, visibleWhere } = require("./tasks/access");
const { announcementVisibility } = require("./announcements");
const { noteVisibility } = require("./notes");
const { activeNow } = require("./notifications");

/*
 * One search over events, tasks, people and documents. It never widens what anyone can
 * see: each kind is filtered by the same rule as the page that lists it.
 */

const MIN_LENGTH = 2;
const MAX_LENGTH = 100;
const TAKE = 5;

const UNIT = { select: { shortName: true } };

const empty = () => ({ events: [], tasks: [], people: [], documents: [] });

/** `term` anywhere in any of `fields`, ignoring case. LIKE wildcards are matched literally. */
const matching = (term, fields) => {
  const contains = term.replace(/[\\%_]/g, "\\$&");
  return {
    OR: fields.map((f) => ({ [f]: { contains, mode: "insensitive" } })),
  };
};

async function findEvents(user, term) {
  const scope = await societyFilter(user);
  // a selected unit that is not an id matches nothing
  if (
    scope.societyId !== undefined &&
    scope.societyId !== NO_SOCIETY &&
    !isValidId(String(scope.societyId))
  )
    return [];
  const rows = await prisma.event.findMany({
    where: { AND: [scope, matching(term, ["title", "venue", "description"])] },
    select: { id: true, title: true, date: true, society: UNIT },
    orderBy: [{ date: "desc" }, { id: "desc" }],
    take: TAKE,
  });
  return rows.map(({ society, ...row }) => ({
    ...row,
    unit: society.shortName,
  }));
}

async function findTasks(user, term) {
  const ctx = await contextFor(user);
  const rows = await prisma.task.findMany({
    where: {
      AND: [visibleWhere(ctx), matching(term, ["title", "description"])],
    },
    select: {
      id: true,
      title: true,
      societyId: true,
      isPrivate: true,
      status: { select: { name: true } },
      society: UNIT,
    },
    orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
    take: TAKE,
  });
  return rows.map(({ society, status, ...row }) => ({
    ...row,
    status: status.name,
    unit: society.shortName,
  }));
}

/**
 * Administrators find any account. Everyone else finds the people of their own unit who
 * hold a current position: the same people they may start a chat with.
 */
async function findPeople(user, term, hub) {
  if (user.isSuperAdmin) {
    const rows = await prisma.user.findMany({
      where: matching(term, ["name", "email"]),
      select: { id: true, name: true, email: true },
      orderBy: [{ name: "asc" }, { id: "asc" }],
      take: TAKE,
    });
    return rows.map((r) => ({ id: r.id, name: r.name, detail: r.email }));
  }
  if (!hub.granted || !user.societyId) return [];
  const appointments = await prisma.appointment.findMany({
    where: { AND: [activeNow(), { societyId: user.societyId }] },
    select: { userId: true },
    distinct: ["userId"],
  });
  const ids = appointments.map((a) => a.userId).filter((id) => id !== user.id);
  const rows = await prisma.user.findMany({
    where: { AND: [{ id: { in: ids } }, matching(term, ["name"])] },
    select: { id: true, name: true },
    orderBy: [{ name: "asc" }, { id: "asc" }],
    take: TAKE,
  });
  return rows.map((r) => ({ id: r.id, name: r.name, detail: "" }));
}

/** Who reads meeting notes of which unit, as the notes route decides it. */
async function hubAccess(user) {
  const { role, scope, permissions } = await resolvePermissions(user.id);
  return {
    granted:
      Boolean(user.isSuperAdmin) ||
      isGrantingLevel(permissions["community_hub:view"]),
    everyUnit:
      Boolean(user.isSuperAdmin) ||
      role === "sb_branch_counselor" ||
      ["global", "student_branch"].includes(scope.type),
    unit:
      scope.type !== "none" && scope.societyId ? String(scope.societyId) : null,
  };
}

/** Reports, meeting notes and announcements, newest first. */
async function findDocuments(user, term, hub) {
  const find = async (model, kind, rule, fields) => {
    const rows = await model.findMany({
      where: { AND: [rule, matching(term, fields)] },
      select: {
        id: true,
        title: true,
        societyId: true,
        updatedAt: true,
        society: UNIT,
      },
      orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
      take: TAKE,
    });
    return rows.map(({ society, ...row }) => ({
      ...row,
      kind,
      unit: society?.shortName ?? "",
    }));
  };

  // reports: administrators any unit, everyone else only their own
  const reportRule = user.isSuperAdmin
    ? {}
    : { societyId: user.societyId || NO_SOCIETY };
  const noteRule = {
    AND: [
      hub.everyUnit ? {} : { societyId: hub.unit || NO_SOCIETY },
      noteVisibility(user),
    ],
  };

  const found = await Promise.all([
    find(prisma.projectReport, "report", reportRule, ["title", "description"]),
    hub.granted
      ? find(prisma.note, "note", noteRule, ["title", "content"])
      : [],
    find(prisma.announcement, "announcement", announcementVisibility(user), [
      "title",
      "message",
    ]),
  ]);
  return found
    .flat()
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .slice(0, TAKE * 2);
}

async function search(user, q) {
  const term = typeof q === "string" ? q.trim() : "";
  if (term.length < MIN_LENGTH || term.length > MAX_LENGTH) return empty();
  const hub = await hubAccess(user);
  const [events, tasks, people, documents] = await Promise.all([
    findEvents(user, term),
    findTasks(user, term),
    findPeople(user, term, hub),
    findDocuments(user, term, hub),
  ]);
  return { events, tasks, people, documents };
}

module.exports = { search };
