const express = require("express");
const { toApi } = require("../db/serialize");
const { authenticate, societyAccess } = require("../middleware/auth");
const { requirePermission } = require("../middleware/rbac");
const events = require("../services/events");
const { respondOrNext } = require("../services/serviceError");
const { deliver } = require("../services/notifications");

const router = express.Router();

// All routes require authentication
router.use(authenticate);

// HTTP only: read the request, call the service, shape the answer. The rules
// (society scope, validation, transactions) live in services/events.js.

/**
 * @route   GET /api/events
 * @desc    Get all events (read access for all)
 * @access  All authenticated users
 */
router.get("/", async (req, res, next) => {
  try {
    const { rows, meta } = await events.listEvents(req.user, req.query);
    return res.json({
      success: true,
      count: rows.length,
      data: rows.map(events.eventToApi),
      meta,
    });
  } catch (error) {
    return respondOrNext(res, next, error);
  }
});

/**
 * @route   GET /api/events/:id
 * @desc    Get event by ID
 * @access  All authenticated users
 */
router.get("/:id", async (req, res, next) => {
  try {
    const event = await events.getEvent(req.user, req.params.id);
    return res.json({ success: true, data: events.eventToApi(event) });
  } catch (error) {
    return respondOrNext(res, next, error);
  }
});

/**
 * @route   POST /api/events
 * @desc    Create new event
 * @access  Admin or Own Office Bearer
 */
router.post(
  "/",
  requirePermission("events", "create"),
  societyAccess,
  async (req, res, next) => {
    try {
      const event = await events.createEvent(req.user, req.body || {});
      return res
        .status(201)
        .json({ success: true, data: events.eventToApi(event) });
    } catch (error) {
      return respondOrNext(res, next, error);
    }
  },
);

// Pushes saved notifications to the people who are online.
const pushTo = (req) => (rows) => deliver(req.app.get("io"), rows);

async function updateEvent(req, res, next) {
  try {
    const event = await events.updateEvent(
      req.user,
      req.params.id,
      req.body || {},
      pushTo(req),
    );
    return res.json({ success: true, data: events.eventToApi(event) });
  } catch (error) {
    return respondOrNext(res, next, error);
  }
}

/**
 * @route   PUT /api/events/:id
 * @desc    Update event
 * @access  Admin or Own Office Bearer
 */
router.put(
  "/:id",
  requirePermission("events", "edit"),
  societyAccess,
  updateEvent,
);

router.patch(
  "/:id",
  requirePermission("events", "edit"),
  societyAccess,
  updateEvent,
);

/**
 * @route   POST /api/events/:id/complete
 * @desc    Mark an event that has taken place as completed
 * @access  Admin or Own Office Bearer
 */
router.post(
  "/:id/complete",
  requirePermission("events", "edit"),
  societyAccess,
  async (req, res, next) => {
    try {
      const event = await events.completeEvent(
        req.user,
        req.params.id,
        pushTo(req),
      );
      return res.json({ success: true, data: events.eventToApi(event) });
    } catch (error) {
      return respondOrNext(res, next, error);
    }
  },
);

/**
 * @route   DELETE /api/events/:id
 * @desc    Delete event
 * @access  Admin or Own Office Bearer
 */
router.delete(
  "/:id",
  requirePermission("events", "delete"),
  societyAccess,
  async (req, res, next) => {
    try {
      await events.deleteEvent(req.user, req.params.id, pushTo(req));
      return res.json({ success: true, message: "Event deleted" });
    } catch (error) {
      return respondOrNext(res, next, error);
    }
  },
);

/**
 * @route   POST /api/events/:id/speakers
 * @desc    Add speaker to event
 * @access  Admin or Own Office Bearer
 */
router.post(
  "/:id/speakers",
  requirePermission("events", "edit"),
  societyAccess,
  async (req, res, next) => {
    try {
      const speakers = await events.addSpeaker(
        req.user,
        req.params.id,
        req.body,
      );
      return res
        .status(201)
        .json({ success: true, data: speakers.map(events.speakerToApi) });
    } catch (error) {
      return respondOrNext(res, next, error);
    }
  },
);

/**
 * @route   POST /api/events/:id/register
 * @desc    Register current user for an event
 * @access  All authenticated users
 */
router.post("/:id/register", async (req, res, next) => {
  try {
    const registration = await events.registerForEvent(req.user, req.params.id);
    const { eventId, userId, ...rest } = registration;
    return res.status(201).json({
      success: true,
      data: { ...toApi(rest), event: eventId, user: userId },
    });
  } catch (error) {
    return respondOrNext(res, next, error);
  }
});

/**
 * @route   GET /api/events/:id/registrations
 * @desc    Get all registered attendees for an event
 * @access  Admin or an office bearer of the event's own society
 */
router.get(
  "/:id/registrations",
  requirePermission("events", "edit"),
  async (req, res, next) => {
    try {
      const rows = await events.listRegistrations(req.user, req.params.id);
      return res.json({
        success: true,
        count: rows.length,
        data: rows.map(({ eventId, userId, user, ...rest }) => ({
          ...toApi(rest),
          event: eventId,
          user,
        })),
      });
    } catch (error) {
      return respondOrNext(res, next, error);
    }
  },
);

module.exports = router;
