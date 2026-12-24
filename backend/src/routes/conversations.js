const express = require("express");
const { prisma } = require("../config/prisma");
const { authenticate } = require("../middleware/auth");
const { requirePermission } = require("../middleware/rbac");
const {
  selectAppointment,
  isActive,
  isSuper,
  unitOf,
} = require("../services/appointments");
const {
  withLastMessages,
  conversationToApi,
  toPlainPreview,
} = require("../utils/conversationPreview");
const {
  MESSAGE_INCLUDE,
  USER_BRIEF,
  messageToApi,
  reactionsByMessage,
} = require("../services/messages");
const { notifyDirectMessage, deliver } = require("../services/notifications");
const { isValidId } = require("../db/ids");
const { toDate } = require("../db/coerce");

const router = express.Router();

// Apply JWT verification using authenticate middleware
router.use(authenticate);

const MAX_RECIPIENTS = 100;
const MAX_SEARCH_LENGTH = 50;

const WITH_USERS = { userOne: USER_BRIEF, userTwo: USER_BRIEF };

const isParticipant = (conversation, userId) =>
  conversation.userOneId === String(userId) ||
  conversation.userTwoId === String(userId);

/**
 * Loads the conversation for :id and checks the caller is one of its two participants. Sends the
 * 400/404/403 itself and returns null when the request must stop.
 */
async function loadOwnConversation(req, res) {
  if (!isValidId(req.params.id)) {
    res.status(400).json({ success: false, message: "Invalid ID format." });
    return null;
  }
  const conversation = await prisma.conversation.findUnique({
    where: { id: req.params.id },
  });
  if (!conversation) {
    res.status(404).json({ success: false, message: "Conversation not found" });
    return null;
  }
  if (!isParticipant(conversation, req.user.id)) {
    res.status(403).json({
      success: false,
      message: "Access denied. You are not a participant in this conversation.",
    });
    return null;
  }
  return conversation;
}

/**
 * @route   GET /api/conversations/recipients[?q=<name fragment>]
 * @desc    The people the caller may start a direct message with: the members of the caller's
 *          OWN society, never the caller. This is not the user directory (GET /users stays
 *          administrator-only); it returns only { id, name }.
 * @access  community_hub:view
 *
 * The society comes from the authenticated user's own record (loaded by `authenticate`),
 * never from the request: a societyId in the query string or body is not read at all. A caller
 * with no society gets an empty list rather than a wider one. This is the same rule POST
 * /conversations enforces for the recipient, so everyone listed here can actually be messaged.
 */
router.get(
  "/recipients",
  requirePermission("community_hub", "view"),
  async (req, res, next) => {
    try {
      const { q } = req.query;
      if (
        q !== undefined &&
        (typeof q !== "string" || q.length > MAX_SEARCH_LENGTH)
      ) {
        return res
          .status(400)
          .json({ success: false, message: "Invalid search text" });
      }

      const societyId = req.user.societyId ? String(req.user.societyId) : null;
      if (!societyId) {
        return res.json({ success: true, count: 0, data: [] });
      }

      // Same rule as starting a conversation: the recipient must hold an
      // active appointment in this unit.
      const appointments = await prisma.appointment.findMany({
        where: { societyId, status: "approved" },
        select: { userId: true, status: true, termStart: true, termEnd: true },
      });
      const recipientIds = [
        ...new Set(
          appointments.filter((a) => isActive(a)).map((a) => a.userId),
        ),
      ].filter((id) => id !== String(req.user.id));

      const term = typeof q === "string" ? q.trim() : "";
      const members = await prisma.user.findMany({
        where: {
          id: { in: recipientIds },
          ...(term ? { name: { contains: term, mode: "insensitive" } } : {}),
        },
        select: { id: true, name: true },
        orderBy: { name: "asc" },
        take: MAX_RECIPIENTS,
      });
      res.json({ success: true, count: members.length, data: members });
    } catch (error) {
      next(error);
    }
  },
);

/**
 * @route   GET /api/conversations
 * @desc    Get all conversations (DMs) for the current user in a society
 * @access  Private
 */
router.get("/", async (req, res, next) => {
  try {
    let societyId = req.query.societyId || req.user.societyId;
    if (societyId !== undefined && societyId !== null) {
      if (typeof societyId !== "string" || !isValidId(societyId)) {
        return res
          .status(400)
          .json({ success: false, message: "Invalid ID format." });
      }
    }
    if (!societyId) {
      const firstSociety = await prisma.society.findFirst({
        orderBy: { createdAt: "asc" },
        select: { id: true },
      });
      societyId = firstSociety?.id;
    }
    if (!societyId) {
      return res.json({ success: true, count: 0, data: [] });
    }

    const userId = String(req.user.id);
    const conversations = await prisma.conversation.findMany({
      where: {
        societyId,
        OR: [{ userOneId: userId }, { userTwoId: userId }],
      },
      include: WITH_USERS,
      orderBy: { updatedAt: "desc" },
    });

    // `conversations` was filtered to the caller's own above; lastMessage is looked up only for those.
    const data = await withLastMessages(conversations);
    res.json({ success: true, count: data.length, data });
  } catch (error) {
    next(error);
  }
});

/**
 * @route   POST /api/conversations
 * @desc    Create or get a DM conversation between current user and another user
 * @access  Private
 */
router.post("/", async (req, res, next) => {
  try {
    const body = req.body && typeof req.body === "object" ? req.body : {};
    // The web client sends { participantIds: [otherUserId] }; direct callers send
    // { recipientId }. Either way a direct message has exactly one OTHER participant; the
    // caller is always the authenticated user and is never taken from the request.
    let recipientId = body.recipientId;
    if (recipientId === undefined && Array.isArray(body.participantIds)) {
      if (body.participantIds.length !== 1) {
        return res.status(400).json({
          success: false,
          message: "Exactly one other participant is required",
        });
      }
      recipientId = body.participantIds[0];
    }
    const callerId = String(req.user.id).toLowerCase();

    if (
      recipientId === undefined ||
      recipientId === null ||
      recipientId === ""
    ) {
      return res
        .status(400)
        .json({ success: false, message: "Recipient User ID is required" });
    }
    if (
      !isValidId(recipientId) ||
      (body.societyId !== undefined && !isValidId(body.societyId))
    ) {
      return res
        .status(400)
        .json({ success: false, message: "Invalid ID format." });
    }
    recipientId = recipientId.toLowerCase();
    if (recipientId === callerId) {
      return res.status(400).json({
        success: false,
        message: "You cannot start a conversation with yourself",
      });
    }

    const isAdmin = Boolean(req.user.isSuperAdmin);
    const callerSocietyId = req.user.societyId
      ? String(req.user.societyId).toLowerCase()
      : null;
    const targetSocietyId = (body.societyId || callerSocietyId || "")
      .toString()
      .toLowerCase();
    if (!targetSocietyId) {
      return res
        .status(400)
        .json({ success: false, message: "Society ID is required" });
    }
    // Only administrators may open a conversation in a society that is not their own.
    if (!isAdmin && targetSocietyId !== (callerSocietyId || "")) {
      return res.status(403).json({
        success: false,
        message: "Access restricted to your own society only.",
      });
    }
    const society = await prisma.society.findUnique({
      where: { id: targetSocietyId },
      select: { id: true },
    });
    if (!society) {
      return res
        .status(404)
        .json({ success: false, message: "Society not found" });
    }
    const recipient = await prisma.user.findUnique({
      where: { id: recipientId },
      select: { id: true },
    });
    if (!recipient) {
      return res
        .status(404)
        .json({ success: false, message: "Recipient not found" });
    }
    // The other participant must hold an active appointment in the target society
    // (or hold an active super admin appointment, which spans all societies).
    const { active: recipientActive, chosen: recipientChosen } =
      await selectAppointment(recipientId, targetSocietyId);
    const recipientIsSuperAdmin = Boolean(
      recipientChosen && isSuper(recipientChosen),
    );
    const recipientInSociety = recipientActive.some(
      (a) => unitOf(a) === targetSocietyId,
    );
    if (!recipientIsSuperAdmin && !recipientInSociety) {
      return res.status(403).json({
        success: false,
        message: "The recipient is not a member of this society.",
      });
    }

    const [userOneId, userTwoId] =
      callerId < recipientId
        ? [callerId, recipientId]
        : [recipientId, callerId];
    const pair = { societyId: targetSocietyId, userOneId, userTwoId };

    // Find or create. Two simultaneous requests for the same pair both pass the lookup; the
    // unique (society, userOne, userTwo) index makes one create fail, which is then read back.
    let conversation = await prisma.conversation.findFirst({ where: pair });
    if (!conversation) {
      try {
        conversation = await prisma.conversation.create({ data: pair });
      } catch (createError) {
        if (createError.code !== "P2002") throw createError;
        conversation = await prisma.conversation.findFirst({ where: pair });
      }
    }

    const populated = await prisma.conversation.findUnique({
      where: { id: conversation.id },
      include: WITH_USERS,
    });

    res.status(201).json({ success: true, data: conversationToApi(populated) });
  } catch (error) {
    next(error);
  }
});

/**
 * @route   GET /api/conversations/:id/messages
 * @desc    Get all messages for a DM conversation
 * @access  Private
 */
router.get("/:id/messages", async (req, res, next) => {
  try {
    const conversation = await loadOwnConversation(req, res);
    if (!conversation) return;

    const messages = await prisma.message.findMany({
      where: { conversationId: conversation.id, parentMessageId: null },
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
});

/**
 * @route   POST /api/conversations/:id/messages
 * @desc    Send a message in a conversation
 * @access  Private
 */
router.post("/:id/messages", async (req, res, next) => {
  try {
    const input = req.body && typeof req.body === "object" ? req.body : {};
    const { plainText, imageUrl, calendarEvent } = input;
    // The web client sends `content`; direct callers send `body` (the channel route accepts both).
    const body = input.body || input.content;
    const conversation = await loadOwnConversation(req, res);
    if (!conversation) return;

    if (!body) {
      return res
        .status(400)
        .json({ success: false, message: "Message body is required" });
    }
    // Body fields go straight into the database: anything but plain strings is rejected so an
    // object cannot be read as a Prisma write operator.
    for (const [field, value] of Object.entries({
      body,
      plainText,
      imageUrl,
    })) {
      if (value !== undefined && value !== null && typeof value !== "string") {
        return res.status(400).json({
          success: false,
          message: "Validation Error",
          errors: [`${field} must be a string`],
        });
      }
    }
    let calendarDate = null;
    let calendarTime = null;
    if (calendarEvent !== undefined && calendarEvent !== null) {
      if (typeof calendarEvent !== "object" || Array.isArray(calendarEvent)) {
        return res.status(400).json({
          success: false,
          message: "Validation Error",
          errors: ["calendarEvent must be an object"],
        });
      }
      if (
        calendarEvent.time !== undefined &&
        calendarEvent.time !== null &&
        typeof calendarEvent.time !== "string"
      ) {
        return res.status(400).json({
          success: false,
          message: "Validation Error",
          errors: ["calendarEvent.time must be a string"],
        });
      }
      calendarDate = calendarEvent.date ? toDate(calendarEvent.date) : null;
      calendarTime = calendarEvent.time || null;
    }

    const { message, notifications } = await prisma.$transaction(async (tx) => {
      const created = await tx.message.create({
        data: {
          body,
          plainText: plainText || body,
          imageUrl: imageUrl || null,
          authorId: String(req.user.id),
          societyId: conversation.societyId,
          conversationId: conversation.id,
          calendarDate,
          calendarTime,
        },
        include: MESSAGE_INCLUDE,
      });
      // Touch the conversation so it sorts to the top of the sidebar.
      await tx.conversation.update({
        where: { id: conversation.id },
        data: { updatedAt: new Date() },
      });
      return {
        message: created,
        notifications: await notifyDirectMessage(tx, {
          conversation,
          sender: req.user,
          preview: toPlainPreview(created),
          at: created.createdAt,
        }),
      };
    });
    deliver(req.app.get("io"), notifications);

    const payload = messageToApi(message, []);
    const io = req.app.get("io");
    if (io) {
      io.to(`conversation_${conversation.id}`).emit("message:new", payload);
    }

    res.status(201).json({ success: true, data: payload });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
