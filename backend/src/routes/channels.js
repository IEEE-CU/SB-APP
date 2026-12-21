const express = require("express");
const { prisma } = require("../config/prisma");
const { authenticate } = require("../middleware/auth");
const {
  requirePermission,
  attachScope,
  isSocietyInScope,
} = require("../middleware/rbac");
const { isValidId } = require("../db/ids");
const {
  MESSAGE_INCLUDE,
  REACTION_INCLUDE,
  assertStrings,
  parseCalendar,
  parsePoll,
  messageToApi,
  reactionToApi,
  reactionsByMessage,
} = require("../services/messages");

const router = express.Router();

// Apply JWT verification using authenticate middleware
router.use(authenticate);

const invalidId = (res) =>
  res.status(400).json({ success: false, message: "Invalid ID format." });

const channelNotFound = (res) =>
  res.status(404).json({ success: false, message: "Channel not found" });

const channelDenied = (res) =>
  res.status(403).json({
    success: false,
    message: "Access denied. You do not have access to this channel.",
  });

const conversationDenied = (res) =>
  res.status(403).json({
    success: false,
    message: "Access denied. You do not have access to this conversation.",
  });

/** The socket room a message's events go to. */
const roomOf = (message) =>
  message.channelId
    ? `channel_${message.channelId}`
    : `conversation_${message.conversationId}`;

/**
 * Resolves whether the current request is authorized to read/act on a given
 * message, based on whichever parent it belongs to:
 * - channel messages are scoped to the user's society (via requirePermission/attachScope)
 * - conversation (DM) messages are scoped to conversation participants only
 */
async function canAccessMessage(req, message) {
  if (message.channelId) {
    const channel = await prisma.channel.findUnique({
      where: { id: message.channelId },
      select: { societyId: true },
    });
    if (!channel) return false;
    return isSocietyInScope(req, channel.societyId);
  }
  if (message.conversationId) {
    const conversation = await prisma.conversation.findUnique({
      where: { id: message.conversationId },
      select: { userOneId: true, userTwoId: true },
    });
    if (!conversation) return false;
    const uid = String(req.user.id);
    return conversation.userOneId === uid || conversation.userTwoId === uid;
  }
  return false;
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

/**
 * @route   GET /api/channels
 * @desc    Get all channels for the user's society or specified societyId
 * @access  Private
 */
router.get(
  "/",
  requirePermission("community_hub", "view"),
  attachScope("societyId"),
  async (req, res, next) => {
    try {
      let societyId;
      if (req.query.societyId !== undefined) {
        if (typeof req.query.societyId !== "string") return invalidId(res);
        if (!isSocietyInScope(req, req.query.societyId)) {
          return res.status(403).json({
            success: false,
            message:
              "Access denied. You do not have access to this society's channels.",
          });
        }
        if (!isValidId(req.query.societyId)) return invalidId(res);
        societyId = req.query.societyId;
      } else {
        societyId = req.userScope?.societyId || req.user.societyId;

        // AUD-029: a society chosen on the caller's behalf is held to the same scope
        // check as one they name. A role whose scope covers no society (for example
        // scope "none") used to get its User.societyId's channels here although every
        // other channel route refuses it.
        if (societyId && !isSocietyInScope(req, societyId)) {
          return res.status(403).json({
            success: false,
            message:
              "Access denied. You do not have access to this society's channels.",
          });
        }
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
        if (firstSociety && isSocietyInScope(req, firstSociety.id)) {
          societyId = firstSociety.id;
        }
      }

      if (!societyId) {
        return res.json({ success: true, count: 0, data: [] });
      }

      const channels = await prisma.channel.findMany({
        where: { societyId: String(societyId) },
        orderBy: { name: "asc" },
      });
      res.json({ success: true, count: channels.length, data: channels });
    } catch (error) {
      next(error);
    }
  },
);

/**
 * @route   GET /api/channels/:id
 * @desc    Get channel details by ID
 * @access  Private
 */
router.get(
  "/:id",
  requirePermission("community_hub", "view"),
  attachScope("societyId"),
  async (req, res, next) => {
    try {
      if (!isValidId(req.params.id)) return invalidId(res);
      const channel = await prisma.channel.findUnique({
        where: { id: req.params.id },
      });
      if (!channel) return channelNotFound(res);
      if (!isSocietyInScope(req, channel.societyId)) return channelDenied(res);
      res.json({ success: true, data: channel });
    } catch (error) {
      next(error);
    }
  },
);

/**
 * @route   POST /api/channels
 * @desc    Create a new channel
 * @access  Private
 */
router.post(
  "/",
  requirePermission("community_hub", "create"),
  attachScope("societyId"),
  async (req, res, next) => {
    try {
      const input = req.body && typeof req.body === "object" ? req.body : {};
      const { name, societyId, icon, type, categoryName } = input;
      assertStrings({ name, societyId, icon, type, categoryName });

      let targetSocietyId;
      if (societyId) {
        if (!isValidId(societyId)) return invalidId(res);
        if (!isSocietyInScope(req, societyId)) {
          return res.status(403).json({
            success: false,
            message:
              "Access denied. You cannot create a channel in this society.",
          });
        }
        targetSocietyId = societyId;
      } else {
        targetSocietyId = req.userScope?.societyId || req.user.societyId;

        // AUD-029: the same scope check as for a society named in the request.
        if (targetSocietyId && !isSocietyInScope(req, targetSocietyId)) {
          return res.status(403).json({
            success: false,
            message:
              "Access denied. You cannot create a channel in this society.",
          });
        }
      }

      if (!name) {
        return res
          .status(400)
          .json({ success: false, message: "Channel name is required" });
      }
      if (!targetSocietyId) {
        return res
          .status(400)
          .json({ success: false, message: "Society ID is required" });
      }
      if (
        type !== undefined &&
        type !== null &&
        !["chat", "board"].includes(type)
      ) {
        return res.status(400).json({
          success: false,
          message: "Validation Error",
          errors: ["type must be chat or board"],
        });
      }

      const channel = await prisma.channel.create({
        data: {
          name,
          societyId: String(targetSocietyId),
          ...(icon ? { icon } : {}),
          categoryName: categoryName || "text channels",
          type: type || "chat",
        },
      });

      res.status(201).json({ success: true, data: channel });
    } catch (error) {
      if (error.code === "P2003") {
        return res
          .status(404)
          .json({ success: false, message: "Society not found" });
      }
      next(error);
    }
  },
);

/**
 * @route   PUT /api/channels/:id
 * @desc    Update channel details
 * @access  Private
 */
router.put(
  "/:id",
  requirePermission("community_hub", "edit"),
  attachScope("societyId"),
  async (req, res, next) => {
    try {
      if (!isValidId(req.params.id)) return invalidId(res);
      const input = req.body && typeof req.body === "object" ? req.body : {};
      const { name, icon, type, categoryName } = input;
      assertStrings({ name, icon, type, categoryName });
      const channel = await prisma.channel.findUnique({
        where: { id: req.params.id },
      });
      if (!channel) return channelNotFound(res);
      if (!isSocietyInScope(req, channel.societyId)) return channelDenied(res);
      if (
        type !== undefined &&
        type !== null &&
        !["chat", "board"].includes(type)
      ) {
        return res.status(400).json({
          success: false,
          message: "Validation Error",
          errors: ["type must be chat or board"],
        });
      }

      const data = {};
      if (name !== undefined) data.name = name;
      if (icon !== undefined && icon !== null) data.icon = icon;
      if (categoryName !== undefined && categoryName !== null) {
        data.categoryName = categoryName;
      }
      if (type !== undefined && type !== null) data.type = type;

      const updated = await prisma.channel.update({
        where: { id: channel.id },
        data,
      });
      res.json({ success: true, data: updated });
    } catch (error) {
      next(error);
    }
  },
);

/**
 * @route   DELETE /api/channels/:id
 * @desc    Delete a channel
 * @access  Private
 */
router.delete(
  "/:id",
  requirePermission("community_hub", "delete"),
  attachScope("societyId"),
  async (req, res, next) => {
    try {
      if (!isValidId(req.params.id)) return invalidId(res);
      const channel = await prisma.channel.findUnique({
        where: { id: req.params.id },
      });
      if (!channel) return channelNotFound(res);
      if (!isSocietyInScope(req, channel.societyId)) return channelDenied(res);

      // The channel's messages (and their replies, reactions and polls) go with it by cascade,
      // in the same statement, so a half-deleted channel cannot exist.
      await prisma.channel.delete({ where: { id: channel.id } });
      res.json({
        success: true,
        message: "Channel and its messages deleted successfully",
      });
    } catch (error) {
      if (error.code === "P2025") return channelNotFound(res);
      next(error);
    }
  },
);

/**
 * @route   GET /api/channels/:id/messages
 * @desc    Get messages for a channel (only top-level messages, i.e., parentMessageId is null)
 * @access  Private
 */
router.get(
  "/:id/messages",
  requirePermission("community_hub", "view"),
  attachScope("societyId"),
  async (req, res, next) => {
    try {
      if (!isValidId(req.params.id)) return invalidId(res);
      const channel = await prisma.channel.findUnique({
        where: { id: req.params.id },
      });
      if (!channel) return channelNotFound(res);
      if (!isSocietyInScope(req, channel.societyId)) return channelDenied(res);

      const messages = await prisma.message.findMany({
        where: { channelId: channel.id, parentMessageId: null },
        include: MESSAGE_INCLUDE,
        orderBy: { createdAt: "asc" },
      });
      const reactions = await reactionsByMessage(
        prisma,
        messages.map((m) => m.id),
      );
      const data = messages.map((m) => messageToApi(m, reactions.get(m.id)));

      res.json({ success: true, count: data.length, data });
    } catch (error) {
      next(error);
    }
  },
);

/**
 * @route   POST /api/channels/:id/messages
 * @desc    Create a message in a channel
 * @access  Private
 */
router.post(
  "/:id/messages",
  requirePermission("community_hub", "create"),
  attachScope("societyId"),
  async (req, res, next) => {
    try {
      if (!isValidId(req.params.id)) return invalidId(res);
      const input = req.body && typeof req.body === "object" ? req.body : {};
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
      } = input;
      const channel = await prisma.channel.findUnique({
        where: { id: req.params.id },
      });
      if (!channel) return channelNotFound(res);
      if (!isSocietyInScope(req, channel.societyId)) return channelDenied(res);

      const messageContent = body || content;
      if (!messageContent) {
        return res
          .status(400)
          .json({ success: false, message: "Message content is required" });
      }
      const firstAttachment = Array.isArray(attachments)
        ? attachments[0]
        : null;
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
      let validatedParentId = null;
      if (requestedParentId) {
        const parent =
          typeof requestedParentId === "string"
            ? await findMessage(requestedParentId)
            : null;
        if (!parent || parent.channelId !== channel.id) {
          return res.status(400).json({
            success: false,
            message: "Parent message does not belong to this channel",
          });
        }
        validatedParentId = parent.id;
      }

      const message = await prisma.message.create({
        data: {
          body: messageContent,
          plainText: plainText || messageContent,
          imageUrl: imageUrl || firstAttachment || null,
          authorId: String(req.user.id),
          societyId: channel.societyId,
          channelId: channel.id,
          calendarDate,
          calendarTime,
          parentMessageId: validatedParentId,
          ...(parsedPoll
            ? {
                pollQuestion: parsedPoll.question,
                pollOptions: { create: parsedPoll.create },
              }
            : {}),
        },
        include: MESSAGE_INCLUDE,
      });

      const payload = messageToApi(message, []);
      const io = req.app.get("io");
      if (io) {
        io.to(`channel_${channel.id}`).emit("message:new", payload);
      }

      res.status(201).json({ success: true, data: payload });
    } catch (error) {
      next(error);
    }
  },
);

/**
 * @route   GET /api/channels/messages/:messageId/replies
 * @desc    Get thread replies for a message
 * @access  Private
 */
router.get(
  "/messages/:messageId/replies",
  requirePermission("community_hub", "view"),
  attachScope("societyId"),
  async (req, res, next) => {
    try {
      if (!isValidId(req.params.messageId)) return invalidId(res);
      const parentMessage = await findMessage(req.params.messageId);
      if (!parentMessage) {
        return res
          .status(404)
          .json({ success: false, message: "Parent message not found" });
      }
      if (!(await canAccessMessage(req, parentMessage))) {
        return conversationDenied(res);
      }

      const replies = await prisma.message.findMany({
        where: { parentMessageId: parentMessage.id },
        include: MESSAGE_INCLUDE,
        orderBy: { createdAt: "asc" },
      });
      const reactions = await reactionsByMessage(
        prisma,
        replies.map((r) => r.id),
      );
      const data = replies.map((r) => messageToApi(r, reactions.get(r.id)));

      res.json({ success: true, count: data.length, data });
    } catch (error) {
      next(error);
    }
  },
);

/**
 * @route   POST /api/channels/messages/:messageId/replies
 * @desc    Create a thread reply for a message
 * @access  Private
 */
router.post(
  "/messages/:messageId/replies",
  requirePermission("community_hub", "create"),
  attachScope("societyId"),
  async (req, res, next) => {
    try {
      const input = req.body && typeof req.body === "object" ? req.body : {};
      const { body, plainText, imageUrl } = input;
      if (!isValidId(req.params.messageId)) return invalidId(res);
      const parentMessage = await findMessage(req.params.messageId);
      if (!parentMessage) {
        return res
          .status(404)
          .json({ success: false, message: "Parent message not found" });
      }
      if (!(await canAccessMessage(req, parentMessage))) {
        return conversationDenied(res);
      }

      if (!body) {
        return res
          .status(400)
          .json({ success: false, message: "Message body is required" });
      }
      assertStrings({ body, plainText, imageUrl });

      // The reply and the parent's thread counters change together or not at all; the counter
      // is incremented in the database so two simultaneous replies are both counted.
      const { reply, parent } = await prisma.$transaction(async (tx) => {
        const created = await tx.message.create({
          data: {
            body,
            plainText: plainText || body,
            imageUrl: imageUrl || null,
            authorId: String(req.user.id),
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
            lastReplyAuthorId: String(req.user.id),
          },
        });
        return { reply: created, parent: updatedParent };
      });

      const payload = messageToApi(reply, []);
      const io = req.app.get("io");
      if (io) {
        io.to(roomOf(parent)).emit("message:reply", {
          parentMessageId: parent.id,
          reply: payload,
          replyCount: parent.replyCount,
          lastReplyTime: parent.lastReplyTime,
          lastReplyAuthorId: parent.lastReplyAuthorId,
        });
      }

      res.status(201).json({ success: true, data: payload });
    } catch (error) {
      next(error);
    }
  },
);

/**
 * @route   POST /api/channels/messages/:messageId/reactions
 * @desc    Add/toggle a reaction to a message
 * @access  Private
 */
router.post(
  "/messages/:messageId/reactions",
  requirePermission("community_hub", "create"),
  attachScope("societyId"),
  async (req, res, next) => {
    try {
      const value = req.body?.value;
      if (!value) {
        return res
          .status(400)
          .json({ success: false, message: "Reaction value is required" });
      }
      if (typeof value !== "string") {
        return res.status(400).json({
          success: false,
          message: "Validation Error",
          errors: ["value must be a string"],
        });
      }

      if (!isValidId(req.params.messageId)) return invalidId(res);

      const message = await findMessage(req.params.messageId);
      if (!message) {
        return res
          .status(404)
          .json({ success: false, message: "Message not found" });
      }
      if (!(await canAccessMessage(req, message))) {
        return conversationDenied(res);
      }

      // Toggle reaction: if exists, remove it. Otherwise, create it. The unique
      // (message, user, value) key makes a double click safe: deleteMany reports whether a row
      // was there, and a racing create that loses is simply a no-op.
      const userId = String(req.user.id);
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

      // Fetch all reactions for the message to emit/return
      const allReactions = (
        await prisma.reaction.findMany({
          where: { messageId: message.id },
          include: REACTION_INCLUDE,
          orderBy: { createdAt: "asc" },
        })
      ).map(reactionToApi);

      const io = req.app.get("io");
      if (io) {
        io.to(roomOf(message)).emit("message:reactions", {
          messageId: message.id,
          reactions: allReactions,
        });
      }

      res.json({ success: true, data: allReactions });
    } catch (error) {
      next(error);
    }
  },
);

/**
 * @route   POST /api/channels/messages/:messageId/poll/vote
 * @desc    Toggle user vote on a poll option
 * @access  Private
 */
router.post(
  "/messages/:messageId/poll/vote",
  requirePermission("community_hub", "create"),
  attachScope("societyId"),
  async (req, res, next) => {
    try {
      const { optionIndex } = req.body || {};
      if (!isValidId(req.params.messageId)) return invalidId(res);
      const message = await findMessage(req.params.messageId);
      if (!message || !message.pollQuestion) {
        return res
          .status(404)
          .json({ success: false, message: "Poll message not found" });
      }
      if (!(await canAccessMessage(req, message))) {
        return conversationDenied(res);
      }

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
        return res
          .status(400)
          .json({ success: false, message: "Invalid option index" });
      }

      const userId = String(req.user.id);
      const optionId = options[optionIndex].id;

      // Single choice: voting for an option moves the user's vote there, and voting again for
      // the same option withdraws it. Done in one transaction so the user never holds two votes.
      await prisma.$transaction(async (tx) => {
        // Lock the poll message so two overlapping votes from one user run one after the other.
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

      const io = req.app.get("io");
      if (io) {
        io.to(roomOf(message)).emit("message:poll:update", updatedMessage);
      }

      res.json({ success: true, data: updatedMessage });
    } catch (error) {
      next(error);
    }
  },
);

module.exports = router;
