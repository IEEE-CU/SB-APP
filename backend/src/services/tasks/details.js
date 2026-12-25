"use strict";

// What hangs off a task: its checklist, comments and attached files.

const { prisma } = require("../../config/prisma");
const { ServiceError } = require("../serviceError");
const { deliver } = require("../notifications");
const { contextFor, abilities } = require("./access");
const input = require("./input");
const shared = require("./shared");
const notices = require("./notify");
const { store, removeBlobs } = require("./blobs");

const MAX_ITEMS = 100;
const MAX_FILES = 20;
const { fail, has } = input;

/** Marks the task as changed, for the screens that sort or refresh by it. */
const touch = (tx, taskId) =>
  tx.task.update({ where: { id: taskId }, data: { updatedAt: new Date() } });

async function addItem(user, taskId, body) {
  const ctx = await contextFor(user);
  const text = input.text(body.text, "text", 300, { required: true });
  return shared.withTask(ctx, taskId, "contribute", async (tx) => {
    const found = await tx.taskChecklistItem.aggregate({
      where: { taskId },
      _count: true,
      _max: { position: true },
    });
    if (found._count >= MAX_ITEMS)
      throw fail(`A checklist can have at most ${MAX_ITEMS} items`);
    const item = await tx.taskChecklistItem.create({
      data: { taskId, text, position: (found._max.position ?? -1) + 1 },
    });
    await touch(tx, taskId);
    await shared.record(tx, ctx, taskId, [`added "${text}" to the checklist`]);
    return item;
  });
}

async function findItem(tx, taskId, itemId) {
  const item = await tx.taskChecklistItem.findFirst({
    where: { id: itemId, taskId },
  });
  if (!item) throw shared.notFound("Checklist item");
  return item;
}

async function updateItem(user, taskId, itemId, body) {
  const ctx = await contextFor(user);
  const data = {};
  if (has(body, "text"))
    data.text = input.text(body.text, "text", 300, { required: true });
  if (has(body, "done")) data.done = input.bool(body.done, "done");
  return shared.withTask(ctx, taskId, "contribute", async (tx) => {
    const item = await findItem(tx, taskId, itemId);
    const updated = await tx.taskChecklistItem.update({
      where: { id: item.id },
      data,
    });
    await touch(tx, taskId);
    if (data.done !== undefined && data.done !== item.done)
      await shared.record(tx, ctx, taskId, [
        `${data.done ? "ticked" : "unticked"} "${updated.text}"`,
      ]);
    return updated;
  });
}

async function removeItem(user, taskId, itemId) {
  const ctx = await contextFor(user);
  await shared.withTask(ctx, taskId, "contribute", async (tx) => {
    const item = await findItem(tx, taskId, itemId);
    await tx.taskChecklistItem.delete({ where: { id: item.id } });
    await touch(tx, taskId);
    await shared.record(tx, ctx, taskId, [
      `removed "${item.text}" from the checklist`,
    ]);
  });
}

/** Saves a comment and tells the people mentioned in it, then the rest of those involved. */
async function addComment(user, taskId, body, io) {
  const ctx = await contextFor(user);
  const content = input.text(body.body, "body", 5000, { required: true });
  const mentions = has(body, "mentions")
    ? input.idList(body.mentions, "mentions", 20)
    : [];
  const { comment, notifications } = await shared.withTask(
    ctx,
    taskId,
    "comment",
    async (tx) => {
      const saved = await tx.taskComment.create({
        data: { taskId, authorId: ctx.userId, body: content },
        include: { author: { select: { id: true, name: true } } },
      });
      await touch(tx, taskId);
      const task = await tx.task.findUnique({
        where: { id: taskId },
        include: { assignees: { select: { userId: true } } },
      });
      // Someone mentioned who cannot see the unit is not told (withHubAccess drops them).
      const told = await notices.mentioned(tx, ctx, task, mentions);
      const already = new Set(told.map((row) => row.userId));
      const others = [
        task.createdById,
        ...task.assignees.map((a) => a.userId),
      ].filter((u) => u && !already.has(u));
      return {
        comment: saved,
        notifications: [
          ...told,
          ...(await notices.commented(tx, ctx, task, others)),
        ],
      };
    },
  );
  deliver(io, notifications);
  return { ...comment, canDelete: true };
}

async function removeComment(user, taskId, commentId) {
  const ctx = await contextFor(user);
  await shared.withTask(ctx, taskId, null, async (tx, task) => {
    const comment = await tx.taskComment.findFirst({
      where: { id: commentId, taskId },
    });
    if (!comment) throw shared.notFound("Comment");
    if (comment.authorId !== ctx.userId && !abilities(ctx, task).delete)
      throw new ServiceError(403, "You can only delete your own comments");
    await tx.taskComment.delete({ where: { id: comment.id } });
    await touch(tx, taskId);
  });
}

/** Multer reads a UTF-8 file name as Latin-1; undo that, and keep only the name itself. */
function cleanName(raw) {
  let name = String(raw || "");
  if ([...name].every((ch) => ch.charCodeAt(0) < 256))
    name = Buffer.from(name, "latin1").toString("utf8");
  name = name
    .split(/[\\/]/)
    .pop()
    // eslint-disable-next-line no-control-regex
    .replace(/[\x00-\x1f\x7f"]/g, "")
    .trim();
  return name.slice(-200) || "file";
}

/** Keeps a short plain extension only; the stored name is otherwise our own. */
const extensionOf = (name) => /\.[a-z0-9]{1,8}$/i.exec(name)?.[0] ?? "";

async function addAttachment(user, taskId, file) {
  const ctx = await contextFor(user);
  if (!file) throw fail("Choose a file to attach");
  if (!file.size) throw fail("That file is empty");
  const fileName = cleanName(file.originalname);
  const mimeType = (file.mimetype || "application/octet-stream").slice(0, 100);

  // Refuse before storing anything.
  await shared.loadTask(prisma, ctx, taskId, "contribute");
  const stored = await store().uploadFile({
    originalname: `file${extensionOf(fileName)}`,
    mimetype: mimeType,
    size: file.size,
    buffer: file.buffer,
  });
  try {
    return await shared.withTask(
      ctx,
      taskId,
      "contribute",
      async (tx, task) => {
        if ((await tx.taskAttachment.count({ where: { taskId } })) >= MAX_FILES)
          throw fail(`A task can have at most ${MAX_FILES} attachments`);
        const { blobName, ...saved } = await tx.taskAttachment.create({
          data: {
            taskId,
            uploadedById: ctx.userId,
            fileName,
            mimeType,
            size: file.size,
            blobName: stored.storedName,
          },
          include: { uploadedBy: { select: { id: true, name: true } } },
        });
        await touch(tx, taskId);
        await shared.record(tx, ctx, taskId, [`attached "${fileName}"`]);
        await shared.audit(tx, ctx, "task_attachment_added", task, "POST");
        return { ...saved, canDelete: true };
      },
    );
  } catch (error) {
    await removeBlobs([stored.storedName]);
    throw error;
  }
}

async function findAttachment(db, taskId, attachmentId) {
  const file = await db.taskAttachment.findFirst({
    where: { id: attachmentId, taskId },
  });
  if (!file) throw shared.notFound("Attachment");
  return file;
}

async function openAttachment(user, taskId, attachmentId) {
  const ctx = await contextFor(user);
  await shared.loadTask(prisma, ctx, taskId);
  const file = await findAttachment(prisma, taskId, attachmentId);
  const blob = await store().downloadFile(file.blobName);
  return { file, stream: blob.stream, length: blob.contentLength };
}

async function removeAttachment(user, taskId, attachmentId) {
  const ctx = await contextFor(user);
  const blobName = await shared.withTask(
    ctx,
    taskId,
    null,
    async (tx, task) => {
      const file = await findAttachment(tx, taskId, attachmentId);
      if (file.uploadedById !== ctx.userId && !abilities(ctx, task).delete)
        throw new ServiceError(403, "You can only remove your own files");
      await tx.taskAttachment.delete({ where: { id: file.id } });
      await touch(tx, taskId);
      await shared.record(tx, ctx, taskId, [`removed "${file.fileName}"`]);
      await shared.audit(tx, ctx, "task_attachment_removed", task, "DELETE");
      return file.blobName;
    },
  );
  await removeBlobs([blobName]);
}

module.exports = {
  addItem,
  updateItem,
  removeItem,
  addComment,
  removeComment,
  addAttachment,
  openAttachment,
  removeAttachment,
};
