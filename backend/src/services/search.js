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
 * One search over events, projects, tasks, chat messages, people and documents. It never
 * widens what anyone can see: each kind is filtered by the same rule as the page that
 * lists it.
 */

const MIN_LENGTH = 2;
const MAX_LENGTH = 100;
// per kind: a few of everything, or more of the one kind asked for
const TAKE = 5;
const TAKE_ONE_KIND = 20;
const MAX_TAKE = 100;
const EXCERPT = 100;

const UNIT = { select: { shortName: true } };

/** The words of a text that may be HTML. */
const plain = (value) =>
  String(value ?? "")
    .replace(/<[^<>]*>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();

/** A short piece of the first text that holds `term`, or "" when none does. */
function excerpt(term, ...values) {
  const needle = term.toLowerCase();
  for (const value of values) {
    const text = plain(value);
    const at = text.toLowerCase().indexOf(needle);
    if (at < 0) continue;
    const from = Math.max(0, at - 30);
    const piece = text.slice(from, from + EXCERPT);
    return (
      (from ? "…" : "") + piece + (from + EXCERPT < text.length ? "…" : "")
    );
  }
  return "";
}

/** The text as the sanitizer stores it inside rich text. */
const encoded = (text) =>
  text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

/** `term` anywhere in any of `fields`, ignoring case. LIKE wildcards are matched literally. */
const matching = (term, fields) => {
  const forms = [...new Set([term, encoded(term)])].map((form) =>
    form.replace(/[\\%_]/g, "\\$&"),
  );
  return {
    OR: fields.flatMap((f) =>
      forms.map((contains) => ({ [f]: { contains, mode: "insensitive" } })),
    ),
  };
};

async function findEvents(user, term, take) {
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
    select: {
      id: true,
      title: true,
      date: true,
      venue: true,
      description: true,
      society: UNIT,
    },
    orderBy: [{ date: "desc" }, { id: "desc" }],
    take,
  });
  return rows.map(({ society, venue, description, ...row }) => ({
    ...row,
    unit: society.shortName,
    match: excerpt(term, venue, description),
  }));
}

/** Projects, by the rule of the projects page. */
async function findProjects(user, term, take) {
  const scope = await societyFilter(user);
  if (
    scope.societyId !== undefined &&
    scope.societyId !== NO_SOCIETY &&
    !isValidId(String(scope.societyId))
  )
    return [];
  const rows = await prisma.project.findMany({
    where: {
      AND: [scope, matching(term, ["title", "description", "sanctioningBody"])],
    },
    select: {
      id: true,
      title: true,
      status: true,
      description: true,
      sanctioningBody: true,
      society: UNIT,
    },
    orderBy: [{ startDate: "desc" }, { id: "desc" }],
    take,
  });
  return rows.map(({ society, description, sanctioningBody, ...row }) => ({
    ...row,
    unit: society.shortName,
    match: excerpt(term, description, sanctioningBody),
  }));
}

/**
 * Chat messages. A channel is read by those who may open it; a direct conversation only by
 * its two people, administrators included.
 */
async function findMessages(user, term, hub, take) {
  const userId = String(user.id);
  const mine = {
    conversation: { OR: [{ userOneId: userId }, { userTwoId: userId }] },
  };
  const channels = hub.everyUnit
    ? { channelId: { not: null } }
    : { channel: { societyId: hub.unit || NO_SOCIETY } };
  const person = { select: { id: true, name: true } };
  const rows = await prisma.message.findMany({
    where: {
      AND: [
        matching(term, ["plainText", "pollQuestion"]),
        { OR: hub.granted ? [mine, channels] : [mine] },
      ],
    },
    select: {
      id: true,
      plainText: true,
      pollQuestion: true,
      createdAt: true,
      channelId: true,
      conversationId: true,
      parentMessageId: true,
      author: person,
      channel: { select: { name: true, societyId: true } },
      conversation: {
        select: { societyId: true, userOne: person, userTwo: person },
      },
    },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take,
  });
  return rows.map((row) => {
    const { channel, conversation } = row;
    const other = conversation
      ? conversation.userOne.id === userId
        ? conversation.userTwo
        : conversation.userOne
      : null;
    return {
      id: row.id,
      channelId: row.channelId,
      conversationId: row.conversationId,
      parentId: row.parentMessageId,
      societyId: (channel ?? conversation).societyId,
      place: channel ? `#${channel.name}` : other.name,
      author: row.author.name,
      date: row.createdAt,
      match:
        excerpt(term, row.plainText, row.pollQuestion) ||
        plain(row.plainText).slice(0, EXCERPT),
    };
  });
}

async function findTasks(user, term, take) {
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
      description: true,
      status: { select: { name: true } },
      society: UNIT,
    },
    orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
    take,
  });
  return rows.map(({ society, status, description, ...row }) => ({
    ...row,
    status: status.name,
    unit: society.shortName,
    match: excerpt(term, description),
  }));
}

/**
 * Administrators find any account. Everyone else finds the people of their own unit who
 * hold a current position: the same people they may start a chat with.
 */
async function findPeople(user, term, hub, take) {
  if (user.isSuperAdmin) {
    const rows = await prisma.user.findMany({
      where: matching(term, ["name", "email"]),
      select: { id: true, name: true, email: true },
      orderBy: [{ name: "asc" }, { id: "asc" }],
      take,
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
    take,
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
async function findDocuments(user, term, hub, take) {
  const find = async (model, kind, rule, fields) => {
    const rows = await model.findMany({
      where: { AND: [rule, matching(term, fields)] },
      select: {
        id: true,
        title: true,
        societyId: true,
        updatedAt: true,
        society: UNIT,
        ...Object.fromEntries(fields.map((f) => [f, true])),
      },
      orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
      take,
    });
    return rows.map((row) => ({
      id: row.id,
      title: row.title,
      societyId: row.societyId,
      updatedAt: row.updatedAt,
      kind,
      unit: row.society?.shortName ?? "",
      match: excerpt(term, ...fields.slice(1).map((f) => row[f])),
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
  return found.flat().sort((a, b) => b.updatedAt - a.updatedAt);
}

const FINDERS = {
  events: (user, term, hub, take) => findEvents(user, term, take),
  projects: (user, term, hub, take) => findProjects(user, term, take),
  tasks: (user, term, hub, take) => findTasks(user, term, take),
  messages: findMessages,
  people: findPeople,
  documents: findDocuments,
};
const KINDS = Object.keys(FINDERS);

/**
 * `{ q, type, limit }`: `type` asks for one kind, and more of it. `more` names the kinds
 * that have matches beyond those returned.
 */
async function search(user, { q, type, limit } = {}) {
  const term = typeof q === "string" ? q.trim() : "";
  const results = Object.fromEntries(KINDS.map((k) => [k, []]));
  if (term.length < MIN_LENGTH || term.length > MAX_LENGTH)
    return { ...results, more: {} };
  const one = KINDS.includes(type) ? type : null;
  const asked = Number.parseInt(limit, 10);
  const size = one
    ? Math.min(asked > 0 ? asked : TAKE_ONE_KIND, MAX_TAKE)
    : TAKE;
  const hub = await hubAccess(user);
  const more = {};
  await Promise.all(
    (one ? [one] : KINDS).map(async (kind) => {
      // documents are three sources in one list
      const shown = !one && kind === "documents" ? size * 2 : size;
      const found = await FINDERS[kind](user, term, hub, shown + 1);
      results[kind] = found.slice(0, shown);
      more[kind] = found.length > shown;
    }),
  );
  return { ...results, more };
}

module.exports = { search };
