"use strict";

const { prisma } = require("../config/prisma");
const { isValidId } = require("../db/ids");
const { isSocietyInScope } = require("../middleware/rbac");
const {
  MESSAGE_INCLUDE,
  REACTION_INCLUDE,
  assertStrings,
  parseCalendar,
  parsePoll,
  messageToApi,
  reactionToApi,
  reactionsByMessage,
} = require("./messages");
const { ServiceError } = require("./serviceError");
const {
  notify,
  notifyDirectMessage,
  withHubAccess,
} = require("./notifications");
const { toPlainPreview } = require("../utils/conversationPreview");

/*
 * Channel, thread and poll rules. The route only reads the request and shapes
 * the answer. Every function takes `ctx`:
 *   { user, scopeFilter, userScope, emit, deliver }
 * where `scopeFilter` / `userScope` come from the RBAC middleware (what
 * isSocietyInScope reads) and `emit(room, event, payload)` sends a Socket.IO
 * event (a no-op when sockets are not running). `deliver(rows)` pushes saved
 * notifications.
 */

const CHANNEL_TYPES = ["chat", "board"];

const invalidId = () => new ServiceError(400, "Invalid ID format.");
const channelNotFound = () => new ServiceError(404, "Channel not found");
const channelDenied = () =>
  new ServiceError(
    403,
    "Access denied. You do not have access to this channel.",
  );
const conversationDenied = () =>
  new ServiceError(
    403,
    "Access denied. You do not have access to this conversation.",
  );

const bodyOf = (body) => (body && typeof body === "object" ? body : {});

/** The socket room a message's events go to. */
const roomOf = (message) =>
  message.channelId
    ? `channel_${message.channelId}`
    : `conversation_${message.conversationId}`;

/**
 * Whether the caller may read/act on a message, based on its parent: channel
 * messages by society scope, conversation (DM) messages by participation.
 */
async function canAccessMessage(ctx, message) {
  if (message.channelId) {
    const channel = await prisma.channel.findUnique({
      where: { id: message.channelId },
      select: { societyId: true },
    });
    if (!channel) return false;
    return isSocietyInScope(ctx, channel.societyId);
  }
  if (message.conversationId) {
    const conversation = await prisma.conversation.findUnique({
      where: { id: message.conversationId },
      select: { userOneId: true, userTwoId: true },
    });
    if (!conversation) return false;
    const uid = String(ctx.user.id);
    return conversation.userOneId === uid || conversation.userTwoId === uid;
  }
  return false;
}

/**
 * Tells the author of `parent` about a reply in a channel. The text is not quoted, and an
 * author who has left the society since is not told at all. In a direct conversation a reply
 * is a message like any other, so the other person is told, whoever wrote the parent.
 */
async function notifyReply(tx, ctx, parent, reply) {
  if (parent.conversationId) {
    return notifyDirectMessage(tx, {
      conversation: await tx.conversation.findUnique({
        where: { id: parent.conversationId },
      }),
      sender: ctx.user,
      preview: toPlainPreview(reply),
      at: reply.createdAt,
    });
  }
  if (parent.authorId === String(ctx.user.id)) return [];
  const allowed = await withHubAccess(tx, [parent.authorId], parent.societyId);
  if (!allowed.length) return [];
  const channel = await tx.channel.findUnique({
    where: { id: parent.channelId },
    select: { name: true },
  });
  return notify(tx, {
    recipients: [parent.authorId],
    actorId: String(ctx.user.id),
    type: "reply",
    title: "New reply",
    message: `${ctx.user.name} replied to your message in #${channel.name}`,
    link: `/channels/${parent.channelId}`,
    societyId: parent.societyId,
  });
}

/** A message by id, or null when the id is not a valid UUID or no such message exists. */
async function findMessage(id) {
  if (!isValidId(id)) return null;
  return prisma.message.findUnique({ where: { id } });
}

/** One message with its author, poll and reactions, shaped for the API. */
async function loadMessageForApi(id) {
  const row = await prisma.message.findUnique({
    where: { id },
    include: MESSAGE_INCLUDE,
  });
  const reactions = await prisma.reaction.findMany({
    where: { messageId: id },
    include: REACTION_INCLUDE,
    orderBy: { createdAt: "asc" },
  });
  return messageToApi(row, reactions.map(reactionToApi));
}

/** A channel the caller may reach: 400 bad id, 404 unknown, 403 other society. */
async function loadChannelInScope(ctx, id) {
  if (!isValidId(id)) throw invalidId();
  const channel = await prisma.channel.findUnique({ where: { id } });
  if (!channel) throw channelNotFound();
  if (!isSocietyInScope(ctx, channel.societyId)) throw channelDenied();
  return channel;
}

/** A message the caller may reach, 404 with `notFound` when missing. */
async function loadMessageInScope(ctx, id, notFound) {
  if (!isValidId(id)) throw invalidId();
  const message = await findMessage(id);
  if (!message) throw new ServiceError(404, notFound);
  if (!(await canAccessMessage(ctx, message))) throw conversationDenied();
  return message;
}

const assertChannelType = (type) => {
  if (type !== undefined && type !== null && !CHANNEL_TYPES.includes(type)) {
    const error = new ServiceError(400, "Validation Error");
    error.errors = ["type must be chat or board"];
    throw error;
  }
};

// ---- channels ----------------------------------------------------------

async function listChannels(ctx, query) {
  let societyId;
  const deniedList = () =>
    new ServiceError(
      403,
      "Access denied. You do not have access to this society's channels.",
    );
  if (query.societyId !== undefined) {
    if (typeof query.societyId !== "string") throw invalidId();
    if (!isSocietyInScope(ctx, query.societyId)) throw deniedList();
    if (!isValidId(query.societyId)) throw invalidId();
    societyId = query.societyId;
  } else {
    societyId = ctx.userScope?.societyId || ctx.user.societyId;

    // AUD-029: a society chosen on the caller's behalf is held to the same scope
    // check as one they name. A role whose scope covers no society (for example
    // scope "none") used to get its User.societyId's channels here although every
    // other channel route refuses it.
    if (societyId && !isSocietyInScope(ctx, societyId)) throw deniedList();
  }

  // With no society of their own, callers whose scope covers every society (the
  // global advisor, branch-wide roles) get the first society, as before. For
  // anyone else it is out of scope, so there is no default and the list is empty
  // rather than another society's channels.
  if (!societyId) {
    const firstSociety = await prisma.society.findFirst({
      orderBy: { createdAt: "asc" },
      select: { id: true },
    });
    if (firstSociety && isSocietyInScope(ctx, firstSociety.id)) {
      societyId = firstSociety.id;
    }
  }
  if (!societyId) return [];

  return prisma.channel.findMany({
    where: { societyId: String(societyId) },
    orderBy: { name: "asc" },
  });
}

const getChannel = (ctx, id) => loadChannelInScope(ctx, id);

async function createChannel(ctx, rawBody) {
  const { name, societyId, icon, type, categoryName } = bodyOf(rawBody);
  assertStrings({ name, societyId, icon, type, categoryName });
  const cannotCreate = () =>
    new ServiceError(
      403,
      "Access denied. You cannot create a channel in this society.",
    );

  let targetSocietyId;
  if (societyId) {
    if (!isValidId(societyId)) throw invalidId();
    if (!isSocietyInScope(ctx, societyId)) throw cannotCreate();
    targetSocietyId = societyId;
  } else {
    targetSocietyId = ctx.userScope?.societyId || ctx.user.societyId;

    // AUD-029: the same scope check as for a society named in the request.
    if (targetSocietyId && !isSocietyInScope(ctx, targetSocietyId)) {
      throw cannotCreate();
    }
  }

  if (!name) throw new ServiceError(400, "Channel name is required");
  if (!targetSocietyId) throw new ServiceError(400, "Society ID is required");
  assertChannelType(type);

  try {
    return await prisma.channel.create({
      data: {
        name,
        societyId: String(targetSocietyId),
        ...(icon ? { icon } : {}),
        categoryName: categoryName || "text channels",
        type: type || "chat",
      },
    });
  } catch (error) {
    if (error.code === "P2003") {
      throw new ServiceError(404, "Society not found");
    }
    throw error;
  }
}

async function updateChannel(ctx, id, rawBody) {
  if (!isValidId(id)) throw invalidId();
  const { name, icon, type, categoryName } = bodyOf(rawBody);
  assertStrings({ name, icon, type, categoryName });
  const channel = await loadChannelInScope(ctx, id);
  assertChannelType(type);

  const data = {};
  if (name !== undefined) data.name = name;
  if (icon !== undefined && icon !== null) data.icon = icon;
  if (categoryName !== undefined && categoryName !== null) {
    data.categoryName = categoryName;
  }
  if (type !== undefined && type !== null) data.type = type;

  return prisma.channel.update({ where: { id: channel.id }, data });
}

async function deleteChannel(ctx, id) {
  const channel = await loadChannelInScope(ctx, id);
  try {
    // The channel's messages (and their replies, reactions and polls) go with it by
    // cascade, in the same statement, so a half-deleted channel cannot exist.
    await prisma.channel.delete({ where: { id: channel.id } });
  } catch (error) {
    if (error.code === "P2025") throw channelNotFound();
    throw error;
  }
}

// ---- messages ----------------------------------------------------------

async function listChannelMessages(ctx, id) {
  const channel = await loadChannelInScope(ctx, id);
  const messages = await prisma.message.findMany({
    where: { channelId: channel.id, parentMessageId: null },
    include: MESSAGE_INCLUDE,
    orderBy: { createdAt: "asc" },
  });
  const reactions = await reactionsByMessage(
    prisma,
    messages.map((m) => m.id),
  );
  return messages.map((m) => messageToApi(m, reactions.get(m.id)));
}

async function createChannelMessage(ctx, id, rawBody) {
  if (!isValidId(id)) throw invalidId();
  const {
    body,
    content,
    plainText,
    imageUrl,
    attachments,
    calendarEvent,
    poll,
    parentId,
    parentMessageId,
  } = bodyOf(rawBody);
  const channel = await loadChannelInScope(ctx, id);

  const messageContent = body || content;
  if (!messageContent) {
    throw new ServiceError(400, "Message content is required");
  }
  const firstAttachment = Array.isArray(attachments) ? attachments[0] : null;
  assertStrings({
    body: messageContent,
    plainText,
    imageUrl,
    "attachments[0]": firstAttachment,
  });
  const { calendarDate, calendarTime } = parseCalendar(calendarEvent);
  const parsedPoll = parsePoll(poll);

  // A reply may only target a parent inside this same channel, otherwise a
  // caller could graft a message onto a thread in another channel/society.
  const requestedParentId = parentMessageId || parentId || null;
  let validatedParent = null;
  if (requestedParentId) {
    const parent =
      typeof requestedParentId === "string"
        ? await findMessage(requestedParentId)
        : null;
    if (!parent || parent.channelId !== channel.id) {
      throw new ServiceError(
        400,
        "Parent message does not belong to this channel",
      );
    }
    validatedParent = parent;
  }

  const { message, notifications } = await prisma.$transaction(async (tx) => {
    const created = await tx.message.create({
      data: {
        body: messageContent,
        plainText: plainText || messageContent,
        imageUrl: imageUrl || firstAttachment || null,
        authorId: String(ctx.user.id),
        societyId: channel.societyId,
        channelId: channel.id,
        calendarDate,
        calendarTime,
        parentMessageId: validatedParent ? validatedParent.id : null,
        ...(parsedPoll
          ? {
              pollQuestion: parsedPoll.question,
              pollOptions: { create: parsedPoll.create },
            }
          : {}),
      },
      include: MESSAGE_INCLUDE,
    });
    return {
      message: created,
      notifications: validatedParent
        ? await notifyReply(tx, ctx, validatedParent, created)
        : [],
    };
  });
  ctx.deliver?.(notifications);

  const payload = messageToApi(message, []);
  ctx.emit(`channel_${channel.id}`, "message:new", payload);
  return payload;
}

async function listReplies(ctx, messageId) {
  const parentMessage = await loadMessageInScope(
    ctx,
    messageId,
    "Parent message not found",
  );
  const replies = await prisma.message.findMany({
    where: { parentMessageId: parentMessage.id },
    include: MESSAGE_INCLUDE,
    orderBy: { createdAt: "asc" },
  });
  const reactions = await reactionsByMessage(
    prisma,
    replies.map((r) => r.id),
  );
  return replies.map((r) => messageToApi(r, reactions.get(r.id)));
}

async function createReply(ctx, messageId, rawBody) {
  const { body, plainText, imageUrl } = bodyOf(rawBody);
  const parentMessage = await loadMessageInScope(
    ctx,
    messageId,
    "Parent message not found",
  );

  if (!body) throw new ServiceError(400, "Message body is required");
  assertStrings({ body, plainText, imageUrl });

  // The reply and the parent's thread counters change together or not at all; the
  // counter is incremented in the database so two simultaneous replies are both
  // counted.
  const { reply, parent, notifications } = await prisma.$transaction(
    async (tx) => {
      const created = await tx.message.create({
        data: {
          body,
          plainText: plainText || body,
          imageUrl: imageUrl || null,
          authorId: String(ctx.user.id),
          societyId: parentMessage.societyId,
          channelId: parentMessage.channelId,
          conversationId: parentMessage.conversationId,
          parentMessageId: parentMessage.id,
        },
        include: MESSAGE_INCLUDE,
      });
      const updatedParent = await tx.message.update({
        where: { id: parentMessage.id },
        data: {
          replyCount: { increment: 1 },
          lastReplyTime: created.createdAt,
          lastReplyAuthorId: String(ctx.user.id),
        },
      });
      return {
        reply: created,
        parent: updatedParent,
        notifications: await notifyReply(tx, ctx, parentMessage, created),
      };
    },
  );
  ctx.deliver?.(notifications);

  const payload = messageToApi(reply, []);
  ctx.emit(roomOf(parent), "message:reply", {
    parentMessageId: parent.id,
    reply: payload,
    replyCount: parent.replyCount,
    lastReplyTime: parent.lastReplyTime,
    lastReplyAuthorId: parent.lastReplyAuthorId,
  });
  return payload;
}

async function toggleReaction(ctx, messageId, rawBody) {
  const value = rawBody?.value;
  if (!value) throw new ServiceError(400, "Reaction value is required");
  if (typeof value !== "string") {
    const error = new ServiceError(400, "Validation Error");
    error.errors = ["value must be a string"];
    throw error;
  }

  const message = await loadMessageInScope(ctx, messageId, "Message not found");

  // Toggle: if it exists, remove it, otherwise create it. The unique
  // (message, user, value) key makes a double click safe: deleteMany reports
  // whether a row was there, and a racing create that loses is a no-op.
  const userId = String(ctx.user.id);
  const removed = await prisma.reaction.deleteMany({
    where: { messageId: message.id, userId, value },
  });
  if (removed.count === 0) {
    try {
      await prisma.reaction.create({
        data: { messageId: message.id, userId, value },
      });
    } catch (createError) {
      if (createError.code !== "P2002") throw createError;
    }
  }

  const allReactions = (
    await prisma.reaction.findMany({
      where: { messageId: message.id },
      include: REACTION_INCLUDE,
      orderBy: { createdAt: "asc" },
    })
  ).map(reactionToApi);

  ctx.emit(roomOf(message), "message:reactions", {
    messageId: message.id,
    reactions: allReactions,
  });
  return allReactions;
}

async function votePoll(ctx, messageId, rawBody) {
  const { optionIndex } = rawBody || {};
  if (!isValidId(messageId)) throw invalidId();
  const message = await findMessage(messageId);
  if (!message || !message.pollQuestion) {
    throw new ServiceError(404, "Poll message not found");
  }
  if (!(await canAccessMessage(ctx, message))) throw conversationDenied();

  const options = await prisma.pollOption.findMany({
    where: { messageId: message.id },
    orderBy: { position: "asc" },
    select: { id: true },
  });
  if (
    !Number.isInteger(optionIndex) ||
    optionIndex < 0 ||
    optionIndex >= options.length
  ) {
    throw new ServiceError(400, "Invalid option index");
  }

  const userId = String(ctx.user.id);
  const optionId = options[optionIndex].id;

  // Single choice: voting for an option moves the user's vote there, and voting
  // again for the same option withdraws it. Done in one transaction so the user
  // never holds two votes.
  await prisma.$transaction(async (tx) => {
    // Lock the poll message so two overlapping votes from one user run one after
    // the other.
    await tx.$queryRaw`SELECT id FROM messages WHERE id = ${message.id}::uuid FOR UPDATE`;
    const removed = await tx.pollVote.deleteMany({
      where: { optionId, userId },
    });
    if (removed.count === 0) {
      await tx.pollVote.deleteMany({
        where: { userId, option: { messageId: message.id } },
      });
      await tx.pollVote.create({ data: { optionId, userId } });
    }
  });

  const updatedMessage = await loadMessageForApi(message.id);
  ctx.emit(roomOf(message), "message:poll:update", updatedMessage);
  return updatedMessage;
}

module.exports = {
  listChannels,
  getChannel,
  createChannel,
  updateChannel,
  deleteChannel,
  listChannelMessages,
  createChannelMessage,
  listReplies,
  createReply,
  toggleReaction,
  votePoll,
};
