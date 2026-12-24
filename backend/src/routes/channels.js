const express = require("express");
const { authenticate } = require("../middleware/auth");
const { requirePermission, attachScope } = require("../middleware/rbac");
const channels = require("../services/channels");
const { ServiceError } = require("../services/serviceError");
const { deliver } = require("../services/notifications");

const router = express.Router();

// Apply JWT verification using authenticate middleware
router.use(authenticate);

/** Answer a ServiceError (with its `errors` list, when it has one); pass anything else on. */
const fail = (res, next, error) => {
  if (!(error instanceof ServiceError)) return next(error);
  const body = { success: false, message: error.message };
  if (error.errors) body.errors = error.errors;
  return res.status(error.statusCode).json(body);
};

/** What the service needs from the request: the caller, their scope and a socket emitter. */
const ctxOf = (req) => ({
  user: req.user,
  scopeFilter: req.scopeFilter,
  userScope: req.userScope,
  emit: (room, event, payload) => {
    const io = req.app.get("io");
    if (io) io.to(room).emit(event, payload);
  },
  deliver: (rows) => deliver(req.app.get("io"), rows),
});

const view = [
  requirePermission("community_hub", "view"),
  attachScope("societyId"),
];
const create = [
  requirePermission("community_hub", "create"),
  attachScope("societyId"),
];

/**
 * @route   GET /api/channels
 * @desc    Get all channels for the user's society or specified societyId
 * @access  Private
 */
router.get("/", ...view, async (req, res, next) => {
  try {
    const data = await channels.listChannels(ctxOf(req), req.query);
    res.json({ success: true, count: data.length, data });
  } catch (error) {
    fail(res, next, error);
  }
});

/**
 * @route   GET /api/channels/:id
 * @desc    Get channel details by ID
 * @access  Private
 */
router.get("/:id", ...view, async (req, res, next) => {
  try {
    res.json({
      success: true,
      data: await channels.getChannel(ctxOf(req), req.params.id),
    });
  } catch (error) {
    fail(res, next, error);
  }
});

/**
 * @route   POST /api/channels
 * @desc    Create a new channel
 * @access  Private
 */
router.post("/", ...create, async (req, res, next) => {
  try {
    const channel = await channels.createChannel(ctxOf(req), req.body);
    res.status(201).json({ success: true, data: channel });
  } catch (error) {
    fail(res, next, error);
  }
});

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
      const updated = await channels.updateChannel(
        ctxOf(req),
        req.params.id,
        req.body,
      );
      res.json({ success: true, data: updated });
    } catch (error) {
      fail(res, next, error);
    }
  },
);

/**
 * @route   DELETE /api/channels/:id
 * @desc    Delete a channel and its messages
 * @access  Private
 */
router.delete(
  "/:id",
  requirePermission("community_hub", "delete"),
  attachScope("societyId"),
  async (req, res, next) => {
    try {
      await channels.deleteChannel(ctxOf(req), req.params.id);
      res.json({
        success: true,
        message: "Channel and its messages deleted successfully",
      });
    } catch (error) {
      fail(res, next, error);
    }
  },
);

/**
 * @route   GET /api/channels/:id/messages
 * @desc    Get top-level messages for a channel
 * @access  Private
 */
router.get("/:id/messages", ...view, async (req, res, next) => {
  try {
    const data = await channels.listChannelMessages(ctxOf(req), req.params.id);
    res.json({ success: true, count: data.length, data });
  } catch (error) {
    fail(res, next, error);
  }
});

/**
 * @route   POST /api/channels/:id/messages
 * @desc    Create a message in a channel
 * @access  Private
 */
router.post("/:id/messages", ...create, async (req, res, next) => {
  try {
    const payload = await channels.createChannelMessage(
      ctxOf(req),
      req.params.id,
      req.body,
    );
    res.status(201).json({ success: true, data: payload });
  } catch (error) {
    fail(res, next, error);
  }
});

/**
 * @route   GET /api/channels/messages/:messageId/replies
 * @desc    Get thread replies for a message
 * @access  Private
 */
router.get("/messages/:messageId/replies", ...view, async (req, res, next) => {
  try {
    const data = await channels.listReplies(ctxOf(req), req.params.messageId);
    res.json({ success: true, count: data.length, data });
  } catch (error) {
    fail(res, next, error);
  }
});

/**
 * @route   POST /api/channels/messages/:messageId/replies
 * @desc    Reply to a message (thread)
 * @access  Private
 */
router.post(
  "/messages/:messageId/replies",
  ...create,
  async (req, res, next) => {
    try {
      const payload = await channels.createReply(
        ctxOf(req),
        req.params.messageId,
        req.body,
      );
      res.status(201).json({ success: true, data: payload });
    } catch (error) {
      fail(res, next, error);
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
  ...create,
  async (req, res, next) => {
    try {
      const data = await channels.toggleReaction(
        ctxOf(req),
        req.params.messageId,
        req.body,
      );
      res.json({ success: true, data });
    } catch (error) {
      fail(res, next, error);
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
  ...create,
  async (req, res, next) => {
    try {
      const data = await channels.votePoll(
        ctxOf(req),
        req.params.messageId,
        req.body,
      );
      res.json({ success: true, data });
    } catch (error) {
      fail(res, next, error);
    }
  },
);

module.exports = router;
