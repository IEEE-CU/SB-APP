"use strict";

const { prisma } = require("../config/prisma");
const {
  notify,
  deliver,
  quoted,
  withAccess,
  withHubAccess,
} = require("./notifications");
const { branchClock, startOfToday } = require("../utils/branchDay");

/*
 * Reminders, sent as notifications the day before something happens, or on the day itself when
 * it was only created (or joined, or assigned) then:
 *   - an event, to the people registered for it;
 *   - an unfinished task, to its owner;
 *   - an unfinished board card, to its assignees who are still in the society.
 *
 * server.js runs this every hour. Each reminder is recorded in sent_reminders in the same
 * transaction as its notification, so it is sent once however often (or on however many
 * instances) this runs, and deleting the notification does not bring it back. The date is part
 * of the record: something moved to another day is reminded again for the new day.
 */

const DAY_MS = 24 * 3600 * 1000;
const KEEP_DAYS = 90;

const dayOf = (date) =>
  date.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    // Dates are stored as midnight UTC.
    timeZone: "UTC",
  });

/** One reminder per calendar day, whatever time of that day is stored. */
const dayKey = (date) => date.toISOString().slice(0, 10);

/** What is coming up, as { key, userIds, ...notification fields }. */
async function upcoming(db, now) {
  // Today and tomorrow, as calendar days.
  const today = startOfToday(now);
  const soon = { gte: today, lt: new Date(today.getTime() + 2 * DAY_MS) };
  const { time } = branchClock(now);
  // An event of today that has begun needs no reminder. Without a clear time it still gets one.
  const begun = (event) =>
    event.date.getTime() < today.getTime() + DAY_MS &&
    /^\d\d:\d\d$/.test(event.time) &&
    event.time <= time;
  const [events, tasks, cards] = await Promise.all([
    db.event.findMany({
      where: {
        date: soon,
        status: { notIn: ["CANCELLED", "COMPLETED", "ARCHIVED"] },
        registrations: { some: { status: "REGISTERED" } },
      },
      include: {
        registrations: {
          where: { status: "REGISTERED" },
          select: { userId: true },
        },
      },
    }),
    db.task.findMany({
      where: {
        dueDate: soon,
        completed: false,
        status: { notIn: ["COMPLETED", "CANCELLED"] },
      },
    }),
    db.boardCard.findMany({
      where: {
        dueDate: soon,
        status: { not: "DONE" },
        assignees: { some: {} },
      },
      include: {
        assignees: { select: { userId: true } },
        channel: { select: { id: true, name: true, societyId: true } },
      },
    }),
  ]);

  return [
    ...events
      .filter((event) => !begun(event))
      .map((event) => ({
        key: `event:${event.id}:${dayKey(event.date)}`,
        userIds: event.registrations.map((r) => r.userId),
        onlyMembersOf: event.societyId,
        title: "Event coming up",
        message: [
          `${quoted(event.title)} is on ${dayOf(event.date)}`,
          event.time && `at ${event.time}`,
          event.venue && `in ${event.venue}`,
        ]
          .filter(Boolean)
          .join(" "),
        link: `/events/${event.id}`,
        societyId: event.societyId,
      })),
    ...tasks.map((task) => ({
      key: `task:${task.id}:${dayKey(task.dueDate)}`,
      userIds: [task.userId],
      title: "Task due soon",
      message: `${quoted(task.title)} is due on ${dayOf(task.dueDate)}`,
      link: "/tasks",
      societyId: task.societyId,
    })),
    ...cards.map((card) => ({
      key: `card:${card.id}:${dayKey(card.dueDate)}`,
      userIds: card.assignees.map((a) => a.userId),
      onlyMembersOf: card.channel.societyId,
      hub: true,
      title: "Card due soon",
      message: `${quoted(card.title)} on #${card.channel.name} is due on ${dayOf(card.dueDate)}`,
      link: `/boards/${card.channel.id}`,
      societyId: card.channel.societyId,
    })),
  ];
}

/** Sends every reminder that is due and was not sent yet. Returns how many were sent. */
async function sendReminders({ io, now = new Date(), db = prisma } = {}) {
  let sent = 0;
  for (const { key, userIds, onlyMembersOf, hub, ...content } of await upcoming(
    db,
    now,
  )) {
    try {
      const rows = await db.$transaction(async (tx) => {
        const recipients = onlyMembersOf
          ? await (hub ? withHubAccess : withAccess)(tx, userIds, onlyMembersOf)
          : userIds;
        if (!recipients.length) return [];
        // Only the people this insert really added have not been reminded before.
        const claimed = await tx.sentReminder.createManyAndReturn({
          data: recipients.map((userId) => ({ userId, key, sentAt: now })),
          skipDuplicates: true,
          select: { userId: true },
        });
        return notify(tx, {
          ...content,
          type: "reminder",
          recipients: claimed.map((c) => c.userId),
        });
      });
      deliver(io, rows);
      sent += rows.length;
    } catch (error) {
      // One bad item must not stop the others; it is tried again in an hour.
      console.error(`Reminder ${key} failed:`, error.message);
    }
  }
  return sent;
}

/** Deletes read notifications and reminder records older than 90 days. */
async function deleteOldNotifications({ now = new Date(), db = prisma } = {}) {
  const before = new Date(now.getTime() - KEEP_DAYS * DAY_MS);
  const { count } = await db.notification.deleteMany({
    where: { isRead: true, createdAt: { lt: before } },
  });
  await db.sentReminder.deleteMany({ where: { sentAt: { lt: before } } });
  return count;
}

module.exports = { sendReminders, deleteOldNotifications };
