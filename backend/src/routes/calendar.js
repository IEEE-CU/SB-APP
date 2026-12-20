const express = require("express");
const { prisma } = require("../config/prisma");
const { authenticate, societyAccess } = require("../middleware/auth");
const {
  requirePermission,
  attachScope,
  isSocietyInScope,
  isGrantingLevel,
} = require("../middleware/rbac");
const { resolvePermissions } = require("../services/resolvePermissions");
const { parseLimit } = require("../utils/pagination");
const { isValidId } = require("../db/ids");
const { ValidationError } = require("../db/validation");
const { toApi } = require("../db/serialize");
const { invalidId, notFound, outOfOwnSociety } = require("../utils/http");
const {
  societyFilter,
  canSeeSociety,
  NO_SOCIETY,
} = require("../utils/societyScope");

const router = express.Router();

// All routes require authentication
router.use(authenticate);

const SOCIETY_SELECT = { select: { id: true, name: true, shortName: true } };
const calendarNotFound = (res) => notFound(res, "Calendar event not found");

/** A calendar row (with its society) as the API has always returned it. */
function calendarToApi(row) {
  const { society, societyId, ...rest } = row;
  return { ...toApi(rest), societyId: society || societyId };
}

/** Only plain strings reach Prisma: an object would be read as a write operator. */
function stringFields(body, fields) {
  const out = {};
  for (const field of fields) {
    if (body[field] === undefined) continue;
    if (typeof body[field] !== "string") {
      throw new ValidationError([`${field} must be a string`]);
    }
    out[field] = body[field];
  }
  return out;
}

const validDate = (value) => {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
};

/**
 * @route   GET /api/calendar/unified
 * @desc    Aggregate CalendarEvent, Message (with a calendar entry), Event, BoardCard and Task rows for a date range
 * @access  All authenticated users
 */
router.get("/unified", attachScope("societyId"), async (req, res, next) => {
  try {
    const { start, end, societyId } = req.query;

    if (!start || !end) {
      return res.status(400).json({
        success: false,
        message: "Start and end dates are required (format: YYYY-MM-DD)",
      });
    }
    if (typeof start !== "string" || typeof end !== "string") {
      return res.status(400).json({
        success: false,
        message: "Start and end dates are required (format: YYYY-MM-DD)",
      });
    }
    if (societyId !== undefined && !isValidId(societyId)) {
      return invalidId(res);
    }

    const startDate = validDate(start);
    const endDate = validDate(end);
    if (!startDate || !endDate) {
      return res.status(400).json({
        success: false,
        message: "Start and end dates must be valid dates (YYYY-MM-DD)",
      });
    }
    // Ensure endDate includes the full end day
    endDate.setHours(23, 59, 59, 999);

    const dateFilter = { gte: startDate, lte: endDate };
    const scoped = await societyFilter(req.user, societyId);

    // AUD (SEC-CLOSE-01): chat messages and board cards are private to their conversation
    // or channel, never to "anyone signed in". They are included only where the caller could
    // read them through the channel / conversation / board APIs themselves:
    //   - a direct message: the caller is one of its two participants;
    //   - a channel message or board card: the caller holds community_hub:view AND the
    //     channel's society is within the caller's society scope (same rule as
    //     routes/channels.js and routes/boards.js).
    // Anything else is left out.
    const resolved = await resolvePermissions(req.user.id);
    const canReadHub = isGrantingLevel(
      resolved.permissions["community_hub:view"],
    );

    const myConversations = await prisma.conversation.findMany({
      where: {
        OR: [{ userOneId: req.user.id }, { userTwoId: req.user.id }],
      },
      select: { id: true },
    });
    let visibleChannelIds = [];
    if (canReadHub) {
      const channels = await prisma.channel.findMany({
        where: req.scopeFilter || {},
        select: { id: true, societyId: true },
      });
      visibleChannelIds = channels
        .filter(
          (channel) =>
            isSocietyInScope(req, channel.societyId) &&
            (!societyId || channel.societyId === societyId),
        )
        .map((channel) => channel.id);
    }

    const messageWhere = {
      calendarDate: dateFilter,
      OR: [
        { conversationId: { in: myConversations.map((c) => c.id) } },
        { channelId: { in: visibleChannelIds } },
      ],
    };
    if (societyId) messageWhere.societyId = societyId;

    const taskWhere = { dueDate: dateFilter, userId: req.user.id };
    if (societyId) taskWhere.societyId = societyId;

    const [calendarEvents, events, messages, boardCards, userTasks] =
      await Promise.all([
        prisma.calendarEvent.findMany({
          where: { date: dateFilter, ...scoped },
          include: { society: SOCIETY_SELECT },
        }),
        prisma.event.findMany({
          where: { date: dateFilter, ...scoped },
          include: { society: SOCIETY_SELECT },
        }),
        prisma.message.findMany({
          where: messageWhere,
          include: {
            society: SOCIETY_SELECT,
            author: { select: { id: true, name: true } },
          },
        }),
        prisma.boardCard.findMany({
          where: {
            dueDate: dateFilter,
            channelId: { in: visibleChannelIds },
          },
        }),
        prisma.task.findMany({ where: taskWhere }),
      ]);

    const unified = [
      ...calendarEvents.map((item) => ({
        id: item.id,
        source: "CalendarEvent",
        title: item.title,
        date: item.date,
        time: item.time,
        venue: item.venue,
        description: item.description,
        status: item.status,
        society: item.society,
      })),
      ...events.map((item) => ({
        id: item.id,
        source: "Event",
        title: item.title,
        date: item.date,
        time: item.time,
        venue: item.venue,
        description: item.description,
        eventType: item.eventType,
        society: item.society,
      })),
      ...messages.map((item) => ({
        id: item.id,
        source: "Message",
        title: item.plainText || item.body,
        date: item.calendarDate,
        time: item.calendarTime,
        venue: "Chat Channel / Conversation",
        description: item.body,
        channelId: item.channelId,
        conversationId: item.conversationId,
        author: item.author,
        society: item.society,
      })),
      ...boardCards.map((item) => ({
        id: item.id,
        source: "BoardCard",
        title: item.title,
        date: item.dueDate,
        time: "End of day",
        venue: `Kanban Board Card (${item.status})`,
        description: item.description,
        priority: item.priority,
        status: item.status,
        channelId: item.channelId,
      })),
      ...userTasks.map((item) => ({
        id: item.id,
        source: "Task",
        title: item.title,
        date: item.dueDate,
        time: "Task Due",
        venue: `Personal Task (${item.categoryName})`,
        description: item.description,
        priority: item.priority,
        status: item.status,
      })),
    ];

    // Sort chronologically by date
    unified.sort((a, b) => new Date(a.date) - new Date(b.date));

    res.json({
      success: true,
      count: unified.length,
      data: unified,
    });
  } catch (error) {
    next(error);
  }
});

/**
 * @route   GET /api/calendar
 * @desc    Get all calendar events
 * @access  All authenticated users
 */
router.get("/", async (req, res, next) => {
  try {
    const { societyId, status, month, year, limit } = req.query;
    if (societyId !== undefined && !isValidId(societyId)) {
      return invalidId(res);
    }

    const where = await societyFilter(req.user, societyId);
    if (status) {
      if (typeof status !== "string") {
        return res
          .status(400)
          .json({ success: false, message: "status must be a string" });
      }
      where.status = status;
    }

    // Filter by month/year if provided
    const y = parseInt(year, 10);
    const m = parseInt(month, 10);
    if (month && year && Number.isFinite(y) && Number.isFinite(m)) {
      where.date = {
        gte: new Date(y, m - 1, 1),
        lte: new Date(y, m, 0, 23, 59, 59),
      };
    } else if (year && Number.isFinite(y)) {
      where.date = {
        gte: new Date(y, 0, 1),
        lte: new Date(y, 11, 31, 23, 59, 59),
      };
    }

    const events = await prisma.calendarEvent.findMany({
      where,
      include: { society: SOCIETY_SELECT },
      orderBy: { date: "asc" },
      take: parseLimit(limit, 200),
    });

    res.json({
      success: true,
      count: events.length,
      data: events.map(calendarToApi),
    });
  } catch (error) {
    next(error);
  }
});

/**
 * @route   GET /api/calendar/:id
 * @desc    Get calendar event by ID
 * @access  All authenticated users
 */
router.get("/:id", async (req, res, next) => {
  try {
    if (!isValidId(req.params.id)) return invalidId(res);
    const event = await prisma.calendarEvent.findUnique({
      where: { id: req.params.id },
      include: { society: SOCIETY_SELECT },
    });

    if (!event || !(await canSeeSociety(req.user, event.society.id))) {
      return calendarNotFound(res);
    }

    res.json({
      success: true,
      data: calendarToApi(event),
    });
  } catch (error) {
    next(error);
  }
});

/**
 * @route   POST /api/calendar
 * @desc    Create new calendar event
 * @access  Admin or Own Office Bearer
 */
router.post(
  "/",
  requirePermission("events", "create"),
  societyAccess,
  async (req, res, next) => {
    try {
      const body = req.body || {};
      // For office bearers, use their society if not specified
      const targetSocietyId = body.societyId || req.user.societyId;

      if (!targetSocietyId) {
        return res.status(400).json({
          success: false,
          message: "Society ID is required",
        });
      }
      if (!isValidId(targetSocietyId)) return invalidId(res);

      const data = stringFields(body, [
        "title",
        "time",
        "venue",
        "description",
        "status",
      ]);
      if (typeof body.date !== "string" && typeof body.date !== "number") {
        throw new ValidationError(["date is required"]);
      }
      data.date = new Date(body.date);
      if (!data.status) delete data.status;

      let created;
      try {
        created = await prisma.calendarEvent.create({
          data: { ...data, societyId: targetSocietyId },
          include: { society: SOCIETY_SELECT },
        });
      } catch (error) {
        if (error.code === "P2003") return notFound(res, "Society not found");
        throw error;
      }

      res.status(201).json({
        success: true,
        data: calendarToApi(created),
      });
    } catch (error) {
      next(error);
    }
  },
);

/**
 * @route   PUT /api/calendar/:id
 * @desc    Update calendar event
 * @access  Admin or Own Office Bearer
 */
router.put(
  "/:id",
  requirePermission("events", "edit"),
  societyAccess,
  async (req, res, next) => {
    try {
      if (!isValidId(req.params.id)) return invalidId(res);
      const event = await prisma.calendarEvent.findUnique({
        where: { id: req.params.id },
      });
      if (!event) return calendarNotFound(res);

      // Check society access for non-super-admin users
      if (
        !req.user.isSuperAdmin &&
        String(req.user.societyId || NO_SOCIETY) !== event.societyId
      ) {
        return outOfOwnSociety(res);
      }

      const body = req.body || {};
      const data = stringFields(body, [
        "title",
        "time",
        "venue",
        "description",
        "status",
      ]);
      if (body.date !== undefined) {
        if (typeof body.date !== "string" && typeof body.date !== "number") {
          throw new ValidationError(["date must be a date"]);
        }
        data.date = new Date(body.date);
      }

      const updated = await prisma.calendarEvent.update({
        where: { id: event.id },
        data,
        include: { society: SOCIETY_SELECT },
      });

      res.json({
        success: true,
        data: calendarToApi(updated),
      });
    } catch (error) {
      next(error);
    }
  },
);

/**
 * @route   DELETE /api/calendar/:id
 * @desc    Delete calendar event
 * @access  Admin or Own Office Bearer
 */
router.delete(
  "/:id",
  requirePermission("events", "delete"),
  societyAccess,
  async (req, res, next) => {
    try {
      if (!isValidId(req.params.id)) return invalidId(res);
      const event = await prisma.calendarEvent.findUnique({
        where: { id: req.params.id },
      });
      if (!event) return calendarNotFound(res);

      // Check society access for non-super-admin users
      if (
        !req.user.isSuperAdmin &&
        String(req.user.societyId || NO_SOCIETY) !== event.societyId
      ) {
        return outOfOwnSociety(res);
      }

      await prisma.calendarEvent.deleteMany({ where: { id: event.id } });

      res.json({
        success: true,
        message: "Calendar event deleted",
      });
    } catch (error) {
      next(error);
    }
  },
);

module.exports = router;
