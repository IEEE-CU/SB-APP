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
const { notFound } = require("../utils/http");

const MAX_LIMIT = 100;
// As many as "select all" can hold; their ids fit well inside the body limit.
const MAX_IDS = 5000;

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
// `asOf` can be sent to GET /ids so that selecting all never covers what arrived later.
router.get("/", authenticate, async (req, res, next) => {
  try {
    const where = filterOf(req.user.id, req.query);
    if (!where) return bad(res, "Unknown status or type");
    const paging = pagination({
      page: req.query.page,
      limit: Math.min(Number(req.query.limit) || 50, MAX_LIMIT),
    });
    // What arrives from here on is neither listed nor covered by "all".
    const asOf = new Date();
    where.createdAt = { lte: asOf };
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

// GET /api/v1/notifications/ids?status=&type=&upTo=
// The ids of everything matching the filter (newest first, up to the limit): what "select all"
// selects, so a later bulk action touches exactly these whatever changes in between.
router.get("/ids", authenticate, async (req, res, next) => {
  try {
    const where = filterOf(req.user.id, req.query);
    if (!where) return bad(res, "Unknown status or type");
    const { upTo } = req.query;
    if (upTo !== undefined) {
      const limit = typeof upTo === "string" ? new Date(upTo) : null;
      if (!limit || Number.isNaN(limit.getTime()))
        return bad(res, "upTo must be a date");
      where.createdAt = { lte: limit };
    }
    const rows = await prisma.notification.findMany({
      where,
      select: { id: true },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: MAX_IDS,
    });
    res.json({ success: true, data: rows.map((n) => n.id) });
  } catch (err) {
    next(err);
  }
});

/*
 * POST /api/v1/notifications/bulk { action: "read" | "unread" | "delete", ids: [...], upTo? }
 * A direct-message row is rewritten by the next message: with `upTo` (when the person chose),
 * one rewritten since is left alone.
 * Only ever touches the caller's own rows; ids that are not theirs are simply not counted.
 */
router.post("/bulk", authenticate, async (req, res, next) => {
  try {
    const body = req.body && typeof req.body === "object" ? req.body : {};
    const { action, ids, upTo } = body;
    if (!["read", "unread", "delete"].includes(action))
      return bad(res, "action must be read, unread or delete");
    if (
      !Array.isArray(ids) ||
      ids.length === 0 ||
      ids.length > MAX_IDS ||
      !ids.every((id) => typeof id === "string" && isValidId(id))
    )
      return bad(res, `Send ids with 1 to ${MAX_IDS} ids`);
    const where = {
      userId: req.user.id,
      id: { in: ids.map((id) => id.toLowerCase()) },
    };
    if (upTo !== undefined) {
      const limit = typeof upTo === "string" ? new Date(upTo) : null;
      if (!limit || Number.isNaN(limit.getTime()))
        return bad(res, "upTo must be a date");
      where.createdAt = { lte: limit };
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

/*
 * PATCH /api/v1/notifications/read-link { link, upTo }
 * The caller has that page open and has seen it up to `upTo`: its notifications up to then are
 * read. Later ones stay unread.
 */
router.patch("/read-link", authenticate, async (req, res, next) => {
  try {
    const { link, upTo } = req.body || {};
    const seen = typeof upTo === "string" ? new Date(upTo) : null;
    if (typeof link !== "string" || !seen || Number.isNaN(seen.getTime()))
      return bad(res, "link and upTo are required");

    const where = {
      userId: req.user.id,
      link,
      isRead: false,
      createdAt: { lte: seen },
    };
    const rows = await prisma.notification.findMany({
      where,
      select: { id: true },
    });
    for (const { id } of rows) {
      // Still not newer than what was seen? A further message would have moved it on.
      const { count } = await prisma.notification.updateMany({
        where: { ...where, id },
        data: { isRead: true },
      });
      if (count) deliverRead(req.app.get("io"), req.user.id, id);
    }
    res.json({ success: true });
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
    if (!isValidId(req.params.id))
      return notFound(res, "Notification not found");
    const id = req.params.id.toLowerCase();

    // Own notifications only: the user id is part of the match.
    const { count } = await prisma.notification.updateMany({
      where: { id, userId: req.user.id },
      data: { isRead: true },
    });
    if (count === 0) return notFound(res, "Notification not found");

    const notification = await prisma.notification.findUnique({
      where: { id },
    });
    if (!notification) return notFound(res, "Notification not found");
    deliverRead(req.app.get("io"), req.user.id, id);
    res.json({ success: true, data: toApi(notification) });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
