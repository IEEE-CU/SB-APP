const express = require("express");
const router = express.Router();
const { prisma } = require("../config/prisma");
const { toApi } = require("../db/serialize");
const { isValidId } = require("../db/ids");
const { authenticate } = require("../middleware/auth");

// GET /api/v1/notifications
router.get("/", authenticate, async (req, res, next) => {
  try {
    const userId = req.user.id;
    const [notifications, unreadCount] = await Promise.all([
      prisma.notification.findMany({
        where: { userId },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: 50,
      }),
      prisma.notification.count({ where: { userId, isRead: false } }),
    ]);

    res.json({
      success: true,
      unreadCount,
      count: notifications.length,
      data: toApi(notifications),
    });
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

    // Own notifications only: the user id is part of the match.
    const { count } = await prisma.notification.updateMany({
      where: { id: req.params.id.toLowerCase(), userId: req.user.id },
      data: { isRead: true },
    });
    if (count === 0) return notFound();

    const notification = await prisma.notification.findUnique({
      where: { id: req.params.id.toLowerCase() },
    });
    res.json({ success: true, data: toApi(notification) });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
