"use strict";

// Who hears about a shared task. A private task never notifies anyone.

const { notify, withHubAccess, quoted } = require("../notifications");

const link = (task) => `/tasks?task=${task.id}`;

/** Sends to those of `recipients` who can still see the unit; returns the rows to deliver. */
async function tell(tx, ctx, task, recipients, type, title, message) {
  if (task.isPrivate || !recipients.length) return [];
  return notify(tx, {
    recipients: await withHubAccess(tx, recipients, task.societyId),
    actorId: ctx.userId,
    type,
    title,
    message,
    link: link(task),
    societyId: task.societyId,
  });
}

const assigned = (tx, ctx, task, recipients) =>
  tell(
    tx,
    ctx,
    task,
    recipients,
    "assignment",
    "Task assigned to you",
    `${ctx.name} assigned you ${quoted(task.title)}`,
  );

const completed = (tx, ctx, task, recipients) =>
  tell(
    tx,
    ctx,
    task,
    recipients,
    "assignment",
    "Task completed",
    `${ctx.name} completed ${quoted(task.title)}`,
  );

const mentioned = (tx, ctx, task, recipients) =>
  tell(
    tx,
    ctx,
    task,
    recipients,
    "mention",
    "You were mentioned",
    `${ctx.name} mentioned you on ${quoted(task.title)}`,
  );

const commented = (tx, ctx, task, recipients) =>
  tell(
    tx,
    ctx,
    task,
    recipients,
    "reply",
    "New comment on a task",
    `${ctx.name} commented on ${quoted(task.title)}`,
  );

module.exports = { assigned, completed, mentioned, commented };
