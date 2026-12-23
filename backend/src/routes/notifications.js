const express = require("express");
const router = express.Router();
const { prisma } = require("../config/prisma");
const { toApi } = require("../db/serialize");
const { isValidId } = require("../db/ids");
const { authenticate } = require("../middleware/auth");
const { pagination, pageMeta } = require("../utils/http");
const {
  NOTIFICATION_TYPES,
  deliverRead,
  deliverChanged,
} = require("../services/notifications");

const MAX_LIMIT = 100;
const MAX_IDS = 100;

const bad = (res, message) => res.status(400).json({ success: false, message });

/** The caller's own notifications, narrowed by status and type. Null when a value is unknown. */
function filterOf(userId, { status, type }) {
  const where = { userId };
  if (status !== undefined && status !== "") {
    if (status !== "read" && status !== "unread") return null;
    where.isRead = status === "read";
  }
  if (type !== undefined && type !== "") {
    if (!NOTIFICATION_TYPES.includes(type)) return null;
    where.type = type;
  }
  return where;
}

// GET /api/v1/notifications?page=&limit=&status=read|unread&type=
// `asOf` can be sent back to POST /bulk so "all" never covers what arrived later.
router.get("/", authenticate, async (req, res, next) => {
  try {
    const where = filterOf(req.user.id, req.query);
    if (!where) return bad(res, "Unknown status or type");
    const paging = pagination({
      page: req.query.page,
      limit: Math.min(Number(req.query.limit) || 50, MAX_LIMIT),
    });
    const asOf = new Date();
    const [notifications, totalItems, unreadCount] = await Promise.all([
      prisma.notification.findMany({
        where,
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        skip: paging.skip,
        take: paging.take,
      }),
      prisma.notification.count({ where }),
      prisma.notification.count({
        where: { userId: req.user.id, isRead: false },
      }),
    ]);

    res.json({
      success: true,
      unreadCount,
      count: notifications.length,
      data: toApi(notifications),
      meta: pageMeta(paging, totalItems),
      asOf,
    });
  } catch (err) {
    next(err);
  }
});

/*
 * POST /api/v1/notifications/bulk
 *   { action: "read" | "unread" | "delete", ids: [...] }                       (up to 100)
 *   { action, all: true, status?, type?, upTo? }    everything matching the filter
 * Only ever touches the caller's own rows; ids that are not theirs are simply not counted.
 */
router.post("/bulk", authenticate, async (req, res, next) => {
  try {
    const body = req.body && typeof req.body === "object" ? req.body : {};
    const { action, ids, all, upTo } = body;
    if (!["read", "unread", "delete"].includes(action))
      return bad(res, "action must be read, unread or delete");

    let where;
    if (all === true && ids === undefined) {
      where = filterOf(req.user.id, body);
      if (!where) return bad(res, "Unknown status or type");
      if (upTo !== undefined) {
        const limit = typeof upTo === "string" ? new Date(upTo) : null;
        if (!limit || Number.isNaN(limit.getTime()))
          return bad(res, "upTo must be a date");
        where.createdAt = { lte: limit };
      }
    } else {
      if (
        all !== undefined ||
        !Array.isArray(ids) ||
        ids.length === 0 ||
        ids.length > MAX_IDS ||
        !ids.every((id) => typeof id === "string" && isValidId(id))
      )
        return bad(res, `Send all: true, or ids with 1 to ${MAX_IDS} ids`);
      where = {
        userId: req.user.id,
        id: { in: ids.map((id) => id.toLowerCase()) },
      };
    }

    const { count } =
      action === "delete"
        ? await prisma.notification.deleteMany({ where })
        : await prisma.notification.updateMany({
            where,
            data: { isRead: action === "read" },
          });
    deliverChanged(req.app.get("io"), req.user.id);
    res.json({ success: true, data: { count } });
  } catch (err) {
    next(err);
  }
});

// PATCH /api/v1/notifications/read-all
router.patch("/read-all", authenticate, async (req, res, next) => {
  try {
    await prisma.notification.updateMany({
      where: { userId: req.user.id, isRead: false },
      data: { isRead: true },
    });
    deliverRead(req.app.get("io"), req.user.id);

    res.json({ success: true, message: "All notifications marked as read" });
  } catch (err) {
    next(err);
  }
});

// PATCH /api/v1/notifications/:id/read
router.patch("/:id/read", authenticate, async (req, res, next) => {
  try {
    const notFound = () =>
      res
        .status(404)
        .json({ success: false, message: "Notification not found" });
    if (!isValidId(req.params.id)) return notFound();
    const id = req.params.id.toLowerCase();

    // Own notifications only: the user id is part of the match.
    const { count } = await prisma.notification.updateMany({
      where: { id, userId: req.user.id },
      data: { isRead: true },
    });
    if (count === 0) return notFound();

    const notification = await prisma.notification.findUnique({
      where: { id },
    });
    if (!notification) return notFound();
    deliverRead(req.app.get("io"), req.user.id, id);
    res.json({ success: true, data: toApi(notification) });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
