"use strict";

const { randomUUID } = require("node:crypto");
const { isValidId } = require("../db/ids");
const { toApi } = require("../db/serialize");

/*
 * In-app notifications. Producers follow two steps:
 *
 *   1. inside the transaction that makes the change:  rows = await notify(tx, {...})
 *   2. after that transaction committed:              deliver(req.app.get("io"), rows)
 *
 * So a notification exists exactly when the change it reports was saved, and nobody is told
 * about a change that was rolled back. The saved row is the source of truth; the socket event
 * only makes it appear at once for people who are online.
 *
 * Rules:
 *   - the person who made the change is never notified about it;
 *   - each recipient gets one row per call, however many times they are listed;
 *   - recipients must be people allowed to see the thing the notification is about.
 */

const NOTIFICATION_TYPES = [
  "announcement",
  "event",
  "report",
  "appointment",
  "assignment",
  "reply",
  "message",
  "reminder",
  "finance",
];
const MAX_TITLE = 120;
const MAX_MESSAGE = 300;
const GRANTING = ["full", "limited_own_scope", "approval"];

const clip = (text, max) => {
  const value = String(text ?? "").trim();
  return value.length > max ? `${value.slice(0, max - 3)}...` : value;
};

/** User-supplied text (a title, a name) shortened to fit inside a sentence. */
const quoted = (text) => `"${clip(text, 80)}"`;

/** The room every live socket of one user is in (joined by the server on connect). */
const userRoom = (userId) => `user:${userId}`;

/**
 * Saves one notification per recipient and returns the rows for `deliver`.
 * `link` is an in-app path; `societyId` is the unit it must be opened under (if any).
 */
async function notify(
  tx,
  {
    recipients,
    actorId = null,
    type,
    title,
    message,
    link = null,
    societyId = null,
  },
) {
  const userIds = [...new Set((recipients || []).filter(isValidId))].filter(
    (id) => id !== actorId,
  );
  if (!userIds.length) return [];
  const createdAt = new Date();
  const rows = userIds.map((userId) => ({
    id: randomUUID(),
    userId,
    type,
    title: clip(title, MAX_TITLE),
    message: clip(message, MAX_MESSAGE),
    link,
    societyId,
    isRead: false,
    createdAt,
  }));
  await tx.notification.createMany({ data: rows });
  return rows;
}

/**
 * Tells the other person in a direct conversation about a message. A conversation has at most
 * one unread notification: while it is unread, further messages update it and move it to the
 * top instead of piling up. Returns the row for `deliver`.
 */
async function notifyDirectMessage(tx, { conversation, sender, preview }) {
  const senderId = String(sender.id);
  const userId =
    conversation.userOneId === senderId
      ? conversation.userTwoId
      : conversation.userOneId;
  if (userId === senderId) return [];
  // Two messages at the same moment must not both find "nothing unread yet". Not FOR UPDATE:
  // saving a message already holds a key-share lock on this row, so that would deadlock.
  await tx.$queryRaw`SELECT id FROM conversations WHERE id = ${conversation.id}::uuid FOR NO KEY UPDATE`;
  const link = `/community?conversation=${conversation.id}`;
  const content = {
    title: clip(`Message from ${sender.name}`, MAX_TITLE),
    message: clip(preview, 140) || "Sent you a message",
  };
  const unread = await tx.notification.findFirst({
    where: { userId, type: "message", link, isRead: false },
    select: { id: true },
  });
  if (unread) {
    const data = { ...content, createdAt: new Date() };
    // Still unread at this moment? Otherwise it was just read: this one is a new notification.
    const { count } = await tx.notification.updateMany({
      where: { id: unread.id, isRead: false },
      data,
    });
    if (count)
      return [
        {
          ...data,
          id: unread.id,
          userId,
          type: "message",
          link,
          societyId: conversation.societyId,
          isRead: false,
        },
      ];
  }
  return notify(tx, {
    recipients: [userId],
    actorId: senderId,
    type: "message",
    ...content,
    link,
    societyId: conversation.societyId,
  });
}

/** Pushes saved notifications to their owners' open tabs. Never throws. */
function deliver(io, rows) {
  if (!io || !rows) return;
  for (const row of rows) {
    try {
      io.to(userRoom(row.userId)).emit("notification:new", toApi(row));
    } catch (error) {
      console.error("Could not push a notification:", error.message);
    }
  }
}

/** Tells the user's other open tabs what was read: one id, or everything (id null). */
function deliverRead(io, userId, id = null) {
  if (io) io.to(userRoom(userId)).emit("notification:read", { id });
}

/** Tells the user's open tabs to read their notifications again (bulk changes). */
function deliverChanged(io, userId) {
  if (io) io.to(userRoom(userId)).emit("notification:changed", {});
}

// ---- who to tell --------------------------------------------------------

/** Appointments that count right now (the same rule as services/appointments isActive). */
const activeNow = (now = new Date()) => ({
  status: "approved",
  termStart: { lte: now },
  OR: [{ termEnd: null }, { termEnd: { gt: now } }],
});

/** Ids of the users who hold a current appointment matching `where`. */
async function holders(tx, where) {
  const rows = await tx.appointment.findMany({
    where: { AND: [activeNow(), where] },
    select: { userId: true },
    distinct: ["userId"],
  });
  return rows.map((r) => r.userId);
}

const superAdmins = (tx) => holders(tx, { role: { level: "super_admin" } });

/** Who an announcement is addressed to (matches visibilityFilter in routes/announcements). */
async function announcementAudience(tx, { targetAudience, societyId }) {
  if (targetAudience === "ALL") return holders(tx, {});
  if (targetAudience === "LEADERSHIP")
    return holders(tx, { role: { level: { not: "member" } } });
  if (targetAudience === "SOCIETY" && societyId)
    return holders(tx, { societyId });
  return [];
}

/** People matching `where` other than the actor; the super admins when there are none. */
async function orSuperAdmins(tx, where, actorId) {
  const found = (await holders(tx, where)).filter((id) => id !== actorId);
  return found.length ? found : superAdmins(tx);
}

/** People who can approve something of this society, by permission key. */
const approversOf = (tx, societyId, permissionKey, actorId) =>
  orSuperAdmins(
    tx,
    {
      societyId,
      role: {
        permissions: {
          some: {
            permission: { key: permissionKey },
            accessLevel: { in: GRANTING },
          },
        },
      },
    },
    actorId,
  );

/** People who can approve an officer of this society (its faculty advisor). */
const appointmentApproversOf = (tx, societyId, actorId) =>
  societyId
    ? orSuperAdmins(
        tx,
        { societyId, role: { name: "society_faculty_advisor" } },
        actorId,
      )
    : superAdmins(tx);

/**
 * Of these users, the ones who may see the society's things now: a current position there, or a
 * branch-wide one. Someone who has left is not told about it, however they were once linked.
 */
const withAccess = (tx, userIds, societyId) =>
  holders(tx, {
    userId: { in: userIds },
    OR: [
      { societyId },
      { role: { level: "super_admin" } },
      { role: { scope: "student_branch" } },
    ],
  });

/** Whether this user currently belongs to the society, or holds a branch-wide position. */
const belongsTo = async (tx, userId, societyId) =>
  (await withAccess(tx, [userId], societyId)).length > 0;

module.exports = {
  NOTIFICATION_TYPES,
  notify,
  notifyDirectMessage,
  deliver,
  deliverRead,
  deliverChanged,
  holders,
  userRoom,
  quoted,
  announcementAudience,
  approversOf,
  appointmentApproversOf,
  belongsTo,
  withAccess,
};
