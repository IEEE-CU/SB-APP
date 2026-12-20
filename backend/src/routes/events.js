const express = require("express");
const { prisma } = require("../config/prisma");
const { isValidId } = require("../db/ids");
const { toInt, toDate } = require("../db/coerce");
const { toApi } = require("../db/serialize");
const { authenticate, societyAccess } = require("../middleware/auth");
const { requirePermission } = require("../middleware/rbac");
const { parseLimit } = require("../utils/pagination");
const {
  EVENT_INCLUDE,
  speakerInput,
  speakerToApi,
  eventToApi,
} = require("../services/events");

const {
  societyFilter,
  canSeeSociety,
  NO_SOCIETY,
} = require("../utils/societyScope");

const router = express.Router();

const invalidIdResponse = (res) =>
  res.status(400).json({ success: false, message: "Invalid ID format." });
const eventNotFound = (res) =>
  res.status(404).json({ success: false, message: "Event not found" });

// All routes require authentication
router.use(authenticate);

// Scalar columns a request may set on an event (images and speakers are lists, handled apart).
const SCALAR_FIELDS = [
  "title",
  "date",
  "time",
  "venue",
  "eventType",
  "participants",
  "description",
  "outcome",
  "participantType",
  "highlights",
  "takeaways",
  "followUpPlan",
  "organizerName",
  "organizerDesignation",
  "collaboration",
];

/** Request values coerced the way the old schema casts did. */
function scalarData(body, { only } = {}) {
  const data = {};
  for (const field of SCALAR_FIELDS) {
    if (only && !only.includes(field)) continue;
    if (body[field] === undefined) continue;
    let value = body[field];
    if (field === "participants") value = toInt(value);
    if (field === "date") value = toDate(value);
    data[field] = value;
  }
  return data;
}

const checkLists = (body) => {
  if (body.images !== undefined && !Array.isArray(body.images))
    return "images must be a list";
  if (
    body.images !== undefined &&
    body.images.some((u) => typeof u !== "string")
  )
    return "images must be a list of URLs";
  if (body.speakers !== undefined && !Array.isArray(body.speakers))
    return "speakers must be a list";
  return null;
};

const listError = (res, message) =>
  res.status(400).json({ success: false, message });

const loadEvent = (id) =>
  isValidId(id)
    ? prisma.event.findUnique({ where: { id }, include: EVENT_INCLUDE })
    : null;

/**
 * @route   GET /api/events
 * @desc    Get all events (read access for all)
 * @access  All authenticated users
 */
router.get("/", async (req, res, next) => {
  try {
    const {
      societyId,
      eventType,
      startDate,
      endDate,
      limit = 100,
      page = 1,
    } = req.query;

    const where = await societyFilter(req.user, societyId);
    // The scope helper answers "no society" with the nil id; only a client-chosen society
    // can be malformed (administrators and branch-wide officers may choose one).
    if (
      where.societyId !== undefined &&
      where.societyId !== NO_SOCIETY &&
      !isValidId(String(where.societyId))
    ) {
      return invalidIdResponse(res);
    }
    if (eventType) {
      if (typeof eventType !== "string") {
        return res.json({
          success: true,
          count: 0,
          data: [],
          meta: emptyMeta(page, limit),
        });
      }
      where.eventType = eventType;
    }
    if (startDate || endDate) {
      where.date = {};
      for (const [key, value] of [
        ["gte", startDate],
        ["lte", endDate],
      ]) {
        if (!value) continue;
        const when = new Date(value);
        if (typeof value !== "string" || Number.isNaN(when.getTime())) {
          return res
            .status(400)
            .json({ success: false, message: "Invalid date." });
        }
        where.date[key] = when;
      }
    }

    const parsedLimit = parseLimit(limit);
    const parsedPage = Math.max(parseInt(page, 10) || 1, 1);
    const skip = (parsedPage - 1) * parsedLimit;

    const [rows, totalItems] = await Promise.all([
      prisma.event.findMany({
        where,
        include: EVENT_INCLUDE,
        orderBy: [{ date: "desc" }, { id: "desc" }],
        skip,
        take: parsedLimit,
      }),
      prisma.event.count({ where }),
    ]);

    return res.json({
      success: true,
      count: rows.length,
      data: rows.map(eventToApi),
      meta: {
        page: parsedPage,
        limit: parsedLimit,
        totalItems,
        totalPages: Math.ceil(totalItems / parsedLimit) || 1,
      },
    });
  } catch (error) {
    return next(error);
  }
});

function emptyMeta(page, limit) {
  return {
    page: parseInt(page, 10) || 1,
    limit: parseLimit(limit),
    totalItems: 0,
    totalPages: 1,
  };
}

/**
 * @route   GET /api/events/:id
 * @desc    Get event by ID
 * @access  All authenticated users
 */
router.get("/:id", async (req, res, next) => {
  try {
    if (!isValidId(req.params.id)) return invalidIdResponse(res);
    const event = await loadEvent(req.params.id);

    // Another society's record is reported as missing, so an id reveals nothing.
    if (!event || !(await canSeeSociety(req.user, event.societyId))) {
      return eventNotFound(res);
    }

    return res.json({
      success: true,
      data: eventToApi(event),
    });
  } catch (error) {
    return next(error);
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
      const body = req.body || {};
      const listProblem = checkLists(body);
      if (listProblem) return listError(res, listProblem);

      // For office bearers, use their society if not specified
      const targetSocietyId = body.societyId || req.user.societyId;

      if (!targetSocietyId) {
        return res.status(400).json({
          success: false,
          message: "Society ID is required",
        });
      }
      if (typeof targetSocietyId !== "string" || !isValidId(targetSocietyId)) {
        return invalidIdResponse(res);
      }

      const data = scalarData({
        ...body,
        eventType: body.eventType || body.type,
      });

      const created = await prisma.$transaction(async (tx) => {
        const event = await tx.event.create({
          data: { ...data, societyId: targetSocietyId },
        });
        const images = body.images || [];
        if (images.length) {
          await tx.eventImage.createMany({
            data: images.map((url, position) => ({
              eventId: event.id,
              url,
              position,
            })),
          });
        }
        const speakers = body.speakers || [];
        if (speakers.length) {
          await tx.eventSpeaker.createMany({
            data: speakers.map((s, position) => ({
              ...speakerInput(s, position),
              eventId: event.id,
            })),
          });
        }
        return event;
      });

      return res.status(201).json({
        success: true,
        data: eventToApi(await loadEvent(created.id)),
      });
    } catch (error) {
      // A society that does not exist is a foreign-key failure.
      if (error.code === "P2003") {
        return res
          .status(404)
          .json({ success: false, message: "Society not found." });
      }
      return next(error);
    }
  },
);

// 404 for a missing event, 403 for another society's (non-administrators), else the event.
async function loadForWrite(req, res) {
  if (!isValidId(req.params.id)) {
    invalidIdResponse(res);
    return null;
  }
  const event = await loadEvent(req.params.id);

  if (!event) {
    eventNotFound(res);
    return null;
  }

  // Check society access for non-super-admin users
  if (!req.user.isSuperAdmin) {
    const userSocietyId = req.user.societyId
      ? String(req.user.societyId)
      : null;
    if (event.societyId !== userSocietyId) {
      res.status(403).json({
        success: false,
        message: "Access restricted to your own society",
      });
      return null;
    }
  }
  return event;
}

/** PUT and PATCH share one implementation: the fields sent are written, lists are replaced. */
async function updateEvent(req, res, next) {
  try {
    const event = await loadForWrite(req, res);
    if (!event) return undefined;

    const body = req.body || {};
    const listProblem = checkLists(body);
    if (listProblem) return listError(res, listProblem);

    const data = scalarData(body);
    // Map 'type' to 'eventType' if present
    if (body.type) data.eventType = body.type;

    await prisma.$transaction(async (tx) => {
      // The scalar columns, the image list and the speaker list change together.
      await tx.event.update({ where: { id: event.id }, data });
      if (body.images !== undefined) {
        await tx.eventImage.deleteMany({ where: { eventId: event.id } });
        if (body.images.length) {
          await tx.eventImage.createMany({
            data: body.images.map((url, position) => ({
              eventId: event.id,
              url,
              position,
            })),
          });
        }
      }
      if (body.speakers !== undefined) {
        await tx.eventSpeaker.deleteMany({ where: { eventId: event.id } });
        if (body.speakers.length) {
          await tx.eventSpeaker.createMany({
            data: body.speakers.map((s, position) => ({
              ...speakerInput(s, position),
              eventId: event.id,
            })),
          });
        }
      }
    });

    return res.json({
      success: true,
      data: eventToApi(await loadEvent(event.id)),
    });
  } catch (error) {
    return next(error);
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
      const event = await loadForWrite(req, res);
      if (!event) return undefined;

      // Speakers, images and registrations belong to the event and go with it (cascade).
      await prisma.event.deleteMany({ where: { id: event.id } });

      return res.json({
        success: true,
        message: "Event deleted",
      });
    } catch (error) {
      return next(error);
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
      const event = await loadForWrite(req, res);
      if (!event) return undefined;

      await prisma.eventSpeaker.create({
        data: {
          ...speakerInput(req.body, event.speakers.length),
          eventId: event.id,
        },
      });
      const speakers = await prisma.eventSpeaker.findMany({
        where: { eventId: event.id },
        orderBy: [{ position: "asc" }, { id: "asc" }],
      });

      return res.status(201).json({
        success: true,
        data: speakers.map(speakerToApi),
      });
    } catch (error) {
      return next(error);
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
    // AUD-020: the event must exist before a registration is created. The
    // registrant is always the authenticated user; nothing in the body is used.
    if (!isValidId(req.params.id)) return invalidIdResponse(res);
    // An event the caller may not see is reported as missing, the same as GET /:id.
    const target = await prisma.event.findUnique({
      where: { id: req.params.id },
      select: { societyId: true },
    });
    if (!target || !(await canSeeSociety(req.user, target.societyId))) {
      return eventNotFound(res);
    }

    // The unique (event, user) index is what makes two concurrent registrations safe: one
    // wins, the other gets the duplicate answer below. The registration and its audit entry
    // commit together.
    const registration = await prisma.$transaction(async (tx) => {
      const row = await tx.eventRegistration.create({
        data: {
          eventId: req.params.id,
          userId: req.user.id,
          status: "REGISTERED",
        },
      });
      await tx.auditLog.create({
        data: {
          userId: req.user.id,
          action: "EVENT_REGISTER",
          module: "events",
          details: { eventId: req.params.id, registrationId: row.id },
        },
      });
      return row;
    });

    const { eventId, userId, ...rest } = registration;
    return res.status(201).json({
      success: true,
      data: { ...toApi(rest), event: eventId, user: userId },
    });
  } catch (error) {
    if (error.code === "P2002") {
      return res.status(400).json({
        success: false,
        message: "User already registered for this event",
      });
    }
    return next(error);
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
      // AUD-020: the society is taken from the stored event, never from the
      // client. Non-admins must belong to it; a missing society never matches.
      if (!isValidId(req.params.id)) return invalidIdResponse(res);
      const event = await prisma.event.findUnique({
        where: { id: req.params.id },
        select: { societyId: true },
      });
      if (!event) return eventNotFound(res);
      if (!req.user.isSuperAdmin) {
        const userSocietyId = req.user.societyId
          ? String(req.user.societyId)
          : null;
        if (!userSocietyId || event.societyId !== userSocietyId) {
          return res.status(403).json({
            success: false,
            message: "Access restricted to your own society",
          });
        }
      }

      const rows = await prisma.eventRegistration.findMany({
        where: { eventId: req.params.id },
        include: { user: { select: { id: true, name: true, email: true } } },
        orderBy: [{ registeredAt: "desc" }, { id: "desc" }],
      });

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
      return next(error);
    }
  },
);

module.exports = router;
