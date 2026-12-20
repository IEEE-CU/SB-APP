const express = require("express");
const { prisma } = require("../config/prisma");
const { toApi } = require("../db/serialize");
const { isValidId } = require("../db/ids");
const { ValidationError } = require("../db/validation");
const { authenticate } = require("../middleware/auth");
const { requirePermission, attachScope } = require("../middleware/rbac");
const { parseLimit } = require("../utils/pagination");

const router = express.Router();

// All routes require authentication
router.use(authenticate);

const AUTHOR = { select: { id: true, name: true, email: true } };

/** A message row with its author, under the key clients have always read. */
function messageToApi(row) {
  const { author, authorId, ...rest } = row;
  return { ...toApi(rest), authorId: author || authorId };
}

/**
 * @route   GET /api/community/messages
 * @desc    Get recent community messages, scoped to the caller's society
 * @access  All authenticated users (own society only, unless globally scoped)
 */
router.get(
  "/messages",
  requirePermission("community_hub", "view"),
  attachScope("societyId"),
  async (req, res, next) => {
    try {
      const { limit = 50 } = req.query;

      // The newest N messages, shown oldest first. (The Mongo version sorted
      // ascending before limiting, so it returned the OLDEST N.)
      const newest = (
        await prisma.communityMessage.findMany({
          where: { ...req.scopeFilter },
          include: { author: AUTHOR },
          orderBy: [{ createdAt: "desc" }, { id: "desc" }],
          take: parseLimit(limit, 50),
        })
      ).reverse();

      res.json({
        success: true,
        count: newest.length,
        data: newest.map(messageToApi),
      });
    } catch (error) {
      next(error);
    }
  },
);

/**
 * @route   POST /api/community/messages
 * @desc    Send a community message
 * @access  All authenticated users
 */
router.post(
  "/messages",
  requirePermission("community_hub", "create"),
  attachScope("societyId"),
  async (req, res, next) => {
    try {
      const { content } = req.body;

      if (!content) {
        return res
          .status(400)
          .json({ success: false, message: "Content is required" });
      }
      // An object here would be read by Prisma as a write operator.
      if (typeof content !== "string") {
        throw new ValidationError(["content must be a string"]);
      }

      // Persist against the scope-resolved society so created messages match
      // the req.scopeFilter the GET handler reads them back with.
      const societyId = req.userScope?.societyId || req.user.societyId || null;
      if (!societyId || !isValidId(societyId)) {
        return res
          .status(400)
          .json({ success: false, message: "Society ID is required" });
      }

      const message = await prisma.communityMessage.create({
        data: { content, authorId: req.user.id, societyId },
        include: { author: AUTHOR },
      });
      const populated = messageToApi(message);

      // Real-time broadcast scoped to the owning society's room, so a message
      // is not delivered to every connected socket regardless of society.
      const io = req.app.get("io");
      if (io && message.societyId) {
        io.to(`society:${message.societyId}`).emit(
          "community:message",
          populated,
        );
      }

      res.status(201).json({
        success: true,
        data: populated,
      });
    } catch (error) {
      next(error);
    }
  },
);

module.exports = router;
