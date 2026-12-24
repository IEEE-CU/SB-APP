const express = require("express");
const { prisma } = require("../config/prisma");
const { authenticate } = require("../middleware/auth");
const {
  requirePermission,
  attachScope,
  isSocietyInScope,
} = require("../middleware/rbac");
const { isValidId } = require("../db/ids");
const { toDate, toInt } = require("../db/coerce");
const { lockChannel } = require("../db/locks");
const {
  notify,
  deliver,
  quoted,
  withHubAccess,
} = require("../services/notifications");

const router = express.Router();
router.use(authenticate);

// Fields a caller may update via PUT /cards/:id. Deliberately excludes
// `channelId` (and any other relationship field that determines the card's
// society scope) so an edit cannot be used to relocate a card past the
// authorization check already performed against its original channel.
const EDITABLE_CARD_FIELDS = [
  "title",
  "description",
  "status",
  "priority",
  "order",
  "dueDate",
  "assignees",
  "projectId",
  "parentCardId",
  "blockedBy",
];

const CARD_STATUSES = ["TODO", "IN_PROGRESS", "IN_REVIEW", "DONE"];
const PRIORITIES = ["LOW", "MEDIUM", "HIGH", "URGENT"];

const CARD_INCLUDE = {
  assignees: {
    select: { user: { select: { id: true, name: true, email: true } } },
  },
  blockedBy: { select: { blockerId: true } },
};

/** A card row in the API shape: assignees as user objects, blockedBy as card ids. */
const cardToApi = (row) => ({
  ...row,
  assignees: (row.assignees || []).map((a) => a.user),
  blockedBy: (row.blockedBy || []).map((b) => b.blockerId),
});

const invalidId = (res) =>
  res.status(400).json({ success: false, message: "Invalid ID format." });
const invalid = (res, errors) =>
  res.status(400).json({ success: false, message: "Validation Error", errors });

/** Id list of up to 100 distinct, well-formed ids (lower-cased), or null. */
const idList = (value) => {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value) || value.length > 100) return null;
  if (!value.every((v) => typeof v === "string" && isValidId(v))) return null;
  return [...new Set(value.map((v) => v.toLowerCase()))];
};

/**
 * Checks the request fields common to create and update. Returns
 * { errors } or { data, assignees, blockedBy } where `data` holds scalar columns only.
 * Every value is type-checked here: an object such as { set: "DONE" } would otherwise
 * be read by Prisma as a write operator.
 */
async function parseCardBody(body, channel, selfId) {
  const errors = [];
  const data = {};
  const has = (k) => body[k] !== undefined;

  for (const f of ["title", "description"]) {
    if (has(f) && typeof body[f] !== "string")
      errors.push(`${f} must be a string`);
    else if (has(f)) data[f] = body[f];
  }
  if (has("status")) {
    if (!CARD_STATUSES.includes(body.status))
      errors.push(`status must be one of ${CARD_STATUSES.join(", ")}`);
    else data.status = body.status;
  }
  if (has("priority")) {
    if (!PRIORITIES.includes(body.priority))
      errors.push(`priority must be one of ${PRIORITIES.join(", ")}`);
    else data.priority = body.priority;
  }
  if (has("order")) {
    const n = toInt(body.order);
    if (!Number.isInteger(n) || Math.abs(n) > 1_000_000)
      errors.push("order must be an integer");
    else data.order = n;
  }
  if (has("dueDate")) {
    if (body.dueDate === null || body.dueDate === "") data.dueDate = null;
    else {
      const d = toDate(body.dueDate);
      if (!(d instanceof Date) || Number.isNaN(d.getTime()))
        errors.push("dueDate must be a valid date");
      else data.dueDate = d;
    }
  }

  // A project and a parent card must belong to this board's own society / board.
  if (has("projectId")) {
    if (body.projectId === null || body.projectId === "") data.projectId = null;
    else if (typeof body.projectId !== "string" || !isValidId(body.projectId))
      errors.push("projectId must be a project id");
    else {
      const project = await prisma.project.findFirst({
        where: {
          id: body.projectId.toLowerCase(),
          societyId: channel.societyId,
        },
        select: { id: true },
      });
      if (!project) errors.push("projectId must be a project of this society");
      else data.projectId = project.id;
    }
  }
  if (has("parentCardId")) {
    if (body.parentCardId === null || body.parentCardId === "")
      data.parentCardId = null;
    else if (
      typeof body.parentCardId !== "string" ||
      !isValidId(body.parentCardId)
    )
      errors.push("parentCardId must be a card id");
    else if (body.parentCardId.toLowerCase() === selfId)
      errors.push("A card cannot be its own parent");
    else {
      const parent = await prisma.boardCard.findFirst({
        where: { id: body.parentCardId.toLowerCase(), channelId: channel.id },
        select: { id: true },
      });
      if (!parent) errors.push("parentCardId must be a card on this board");
      else data.parentCardId = parent.id;
    }
  }

  let assignees;
  if (has("assignees")) {
    assignees = idList(body.assignees);
    if (assignees === null) errors.push("assignees must be a list of user ids");
    else if (assignees.length) {
      // Only people of the board's own society (home society or an appointment
      // there), so a card cannot be used to probe other societies' users.
      const found = await prisma.user.count({
        where: {
          id: { in: assignees },
          OR: [
            { societyId: channel.societyId },
            { appointments: { some: { societyId: channel.societyId } } },
          ],
        },
      });
      if (found !== assignees.length)
        errors.push("assignees must all be members of this society");
    }
  }
  let blockedBy;
  if (has("blockedBy")) {
    blockedBy = idList(body.blockedBy);
    if (blockedBy === null) errors.push("blockedBy must be a list of card ids");
    else if (selfId && blockedBy.includes(selfId))
      errors.push("A card cannot block itself");
    else if (blockedBy.length) {
      const found = await prisma.boardCard.count({
        where: { id: { in: blockedBy }, channelId: channel.id },
      });
      if (found !== blockedBy.length)
        errors.push("blockedBy must list cards on this board");
    }
  }

  return { errors, data, assignees, blockedBy };
}

/**
 * Fetches the channel a board belongs to and verifies the caller's scope
 * covers that channel's society. Returns the channel on success, or null
 * after already writing the appropriate 400/404/403 response.
 */
async function loadScopedChannel(req, res, channelId) {
  if (typeof channelId !== "string" || !isValidId(channelId)) {
    invalidId(res);
    return null;
  }
  const channel = await prisma.channel.findUnique({
    where: { id: channelId.toLowerCase() },
  });
  if (!channel) {
    res.status(404).json({ success: false, message: "Channel not found" });
    return null;
  }
  if (!isSocietyInScope(req, channel.societyId)) {
    res.status(403).json({
      success: false,
      message: "Access denied. You do not have access to this board.",
    });
    return null;
  }
  return channel;
}

/** Tells people a card was just assigned to them (inside the card's transaction). */
const notifyAssigned = async (tx, req, channel, card, recipients) =>
  notify(tx, {
    recipients: await withHubAccess(tx, recipients, channel.societyId),
    actorId: req.user.id,
    type: "assignment",
    title: "Card assigned to you",
    message: `${req.user.name} assigned you ${quoted(card.title)} on #${channel.name}`,
    link: `/boards/${channel.id}`,
    societyId: channel.societyId,
  });

/**
 * @route   GET /api/boards/:channelId/cards
 * @desc    Get all board cards for a channel
 */
router.get(
  "/:channelId/cards",
  requirePermission("community_hub", "view"),
  attachScope("societyId"),
  async (req, res, next) => {
    try {
      const channel = await loadScopedChannel(req, res, req.params.channelId);
      if (!channel) return;

      const cards = await prisma.boardCard.findMany({
        where: { channelId: channel.id },
        include: CARD_INCLUDE,
        orderBy: [{ order: "asc" }, { createdAt: "asc" }, { id: "asc" }],
      });
      res.json({
        success: true,
        count: cards.length,
        data: cards.map(cardToApi),
      });
    } catch (error) {
      next(error);
    }
  },
);

/**
 * @route   POST /api/boards/:channelId/cards
 * @desc    Create a new card on a board channel
 */
router.post(
  "/:channelId/cards",
  requirePermission("community_hub", "create"),
  attachScope("societyId"),
  async (req, res, next) => {
    try {
      const channel = await loadScopedChannel(req, res, req.params.channelId);
      if (!channel) return;

      const body = req.body && typeof req.body === "object" ? req.body : {};
      if (!body.title) {
        return res
          .status(400)
          .json({ success: false, message: "Card title is required" });
      }
      const parsed = await parseCardBody(body, channel, null);
      if (parsed.errors.length) return invalid(res, parsed.errors);
      const { data, assignees = [], blockedBy = [] } = parsed;
      // Creation never takes an explicit position or parent: the card goes to the end of
      // its column.
      delete data.order;
      delete data.parentCardId;
      const status = data.status || "TODO";

      // The next position in the column is read and used under a lock on the board, so
      // two simultaneous creates cannot get the same order.
      const { card, notifications } = await prisma.$transaction(async (tx) => {
        await lockChannel(tx, channel.id);
        const last = await tx.boardCard.aggregate({
          where: { channelId: channel.id, status },
          _max: { order: true },
        });
        const order = last._max.order === null ? 0 : last._max.order + 1;
        const row = await tx.boardCard.create({
          data: {
            ...data,
            description: data.description || "",
            status,
            priority: data.priority || "MEDIUM",
            dueDate: data.dueDate || null,
            projectId: data.projectId || null,
            channelId: channel.id,
            order,
            assignees: { create: assignees.map((userId) => ({ userId })) },
            blockedBy: {
              create: blockedBy.map((blockerId) => ({ blockerId })),
            },
          },
          include: CARD_INCLUDE,
        });
        return {
          card: row,
          notifications: await notifyAssigned(tx, req, channel, row, assignees),
        };
      });
      deliver(req.app.get("io"), notifications);

      res.status(201).json({ success: true, data: cardToApi(card) });
    } catch (error) {
      next(error);
    }
  },
);

/**
 * @route   PUT /api/boards/cards/:id
 * @desc    Update card status, title, order, or priority
 */
router.put(
  "/cards/:id",
  requirePermission("community_hub", "edit"),
  attachScope("societyId"),
  async (req, res, next) => {
    try {
      if (!isValidId(req.params.id)) return invalidId(res);
      const id = req.params.id.toLowerCase();
      const card = await prisma.boardCard.findUnique({ where: { id } });
      if (!card) {
        return res
          .status(404)
          .json({ success: false, message: "Card not found" });
      }
      const channel = await loadScopedChannel(req, res, card.channelId);
      if (!channel) return;

      const body = req.body && typeof req.body === "object" ? req.body : {};
      // Only the allow-listed fields are looked at; anything else is ignored.
      const allowed = {};
      for (const f of EDITABLE_CARD_FIELDS)
        if (body[f] !== undefined) allowed[f] = body[f];
      if (allowed.title !== undefined && !allowed.title)
        return invalid(res, ["title is required"]);
      const parsed = await parseCardBody(allowed, channel, id);
      if (parsed.errors.length) return invalid(res, parsed.errors);
      const { data, assignees, blockedBy } = parsed;

      // The change and the "done" announcement are committed together.
      let notifications = [];
      const updated = await prisma.$transaction(async (tx) => {
        // Serialise card updates on the board so concurrent relation rewrites
        // replace one another instead of merging into a union.
        await lockChannel(tx, channel.id);
        // The status change is decided on the row as it is now, not as it was read.
        const current = await tx.boardCard.findUnique({
          where: { id },
          select: { status: true, assignees: { select: { userId: true } } },
        });
        if (!current) return null;
        if (assignees) {
          await tx.boardCardAssignee.deleteMany({ where: { cardId: id } });
          if (assignees.length)
            await tx.boardCardAssignee.createMany({
              data: assignees.map((userId) => ({ cardId: id, userId })),
            });
        }
        if (blockedBy) {
          await tx.boardCardBlocker.deleteMany({ where: { cardId: id } });
          if (blockedBy.length)
            await tx.boardCardBlocker.createMany({
              data: blockedBy.map((blockerId) => ({ cardId: id, blockerId })),
            });
        }
        const row = await tx.boardCard.update({
          where: { id },
          data,
          include: CARD_INCLUDE,
        });

        // Only people who were not on the card before are told.
        const before = new Set(current.assignees.map((a) => a.userId));
        notifications = await notifyAssigned(
          tx,
          req,
          channel,
          row,
          (assignees || []).filter((userId) => !before.has(userId)),
        );

        // Auto-post an announcement to the board's channel when a card becomes DONE.
        if (data.status === "DONE" && current.status !== "DONE") {
          // A long title is shortened so the announcement stays within the message limits.
          const title =
            row.title.length > 200
              ? `${row.title.slice(0, 197)}...`
              : row.title;
          await tx.message.create({
            data: {
              body: `🎉 Task Completed: **${title}** has been marked as DONE on board #${channel.name}!`,
              plainText: `🎉 Task Completed: ${title} has been marked as DONE on board #${channel.name}!`,
              authorId: req.user.id,
              societyId: channel.societyId,
              channelId: channel.id,
            },
          });
        }
        return row;
      });
      if (!updated) {
        return res
          .status(404)
          .json({ success: false, message: "Card not found" });
      }

      deliver(req.app.get("io"), notifications);

      res.json({ success: true, data: cardToApi(updated) });
    } catch (error) {
      next(error);
    }
  },
);

/**
 * @route   DELETE /api/boards/cards/:id
 * @desc    Delete a card
 */
router.delete(
  "/cards/:id",
  requirePermission("community_hub", "delete"),
  attachScope("societyId"),
  async (req, res, next) => {
    try {
      if (!isValidId(req.params.id)) return invalidId(res);
      const id = req.params.id.toLowerCase();
      const card = await prisma.boardCard.findUnique({ where: { id } });
      if (!card) {
        return res
          .status(404)
          .json({ success: false, message: "Card not found" });
      }
      const channel = await loadScopedChannel(req, res, card.channelId);
      if (!channel) return;

      await prisma.boardCard.deleteMany({ where: { id } });
      res.json({ success: true, message: "Card deleted" });
    } catch (error) {
      next(error);
    }
  },
);

// Exposed for unit testing the PUT /cards/:id allow-list without a DB.
router.EDITABLE_CARD_FIELDS = EDITABLE_CARD_FIELDS;

module.exports = router;
