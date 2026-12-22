const express = require("express");
const { prisma } = require("../config/prisma");
const { isValidId } = require("../db/ids");
const { setPassword } = require("../services/users");
const { authenticate, adminOnly } = require("../middleware/auth");
const { authLimiter } = require("../middleware/rateLimiter");
const { disconnectUserSockets } = require("../services/presenceService");

const router = express.Router();

// The list/detail responses have always shown the user's society as { id, name, shortName }
// under `societyId` (null when the user has none). Keep that shape.
const withPopulatedSociety = ({ society, ...user }) => ({
  ...user,
  societyId: society || null,
});

// All routes require authentication
router.use(authenticate);

/**
 * @route   GET /api/users
 * @desc    Get all users
 * @access  Admin only
 */
router.get("/", adminOnly, async (req, res, next) => {
  try {
    const rows = await prisma.user.findMany({
      omit: { password: true, passwordChangedAt: true },
      include: {
        society: { select: { id: true, name: true, shortName: true } },
      },
      orderBy: { name: "asc" },
    });
    const users = rows.map(withPopulatedSociety);

    res.json({
      success: true,
      count: users.length,
      data: users,
    });
  } catch (error) {
    next(error);
  }
});

/**
 * @route   GET /api/users/:id
 * @desc    Get user by ID
 * @access  Admin only
 */
router.get("/:id", adminOnly, async (req, res, next) => {
  try {
    const row = isValidId(req.params.id)
      ? await prisma.user.findUnique({
          where: { id: req.params.id },
          omit: { password: true, passwordChangedAt: true },
          include: {
            society: { select: { id: true, name: true, shortName: true } },
          },
        })
      : null;
    const user = row && withPopulatedSociety(row);

    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User not found",
      });
    }

    res.json({
      success: true,
      data: user,
    });
  } catch (error) {
    next(error);
  }
});

/**
 * @route   POST /api/users/:id/reset-password
 * @desc    Reset user's password (Admin only)
 * @access  Admin only
 */
router.post(
  "/:id/reset-password",
  adminOnly,
  authLimiter,
  async (req, res, next) => {
    try {
      const { newPassword } = req.body;

      if (typeof newPassword !== "string" || newPassword.length < 15) {
        return res.status(400).json({
          success: false,
          message: "Password must be at least 15 characters",
        });
      }

      const target = isValidId(req.params.id)
        ? await prisma.user.findUnique({
            where: { id: req.params.id },
            select: { id: true, name: true },
          })
        : null;
      if (!target) {
        return res.status(404).json({
          success: false,
          message: "User not found",
        });
      }

      // setPassword stamps passwordChangedAt in the same statement: every token issued to
      // this user before now is refused, and their live sockets are closed (only after the
      // new password is stored).
      const user = await setPassword(target.id, newPassword, undefined, {
        mustChange: true,
      });
      try {
        const io =
          req.app && typeof req.app.get === "function"
            ? req.app.get("io")
            : null;
        if (io) disconnectUserSockets(io, user.id);
      } catch (socketError) {
        console.error(
          "Could not close the user's sockets after a password reset:",
          socketError.message,
        );
      }

      res.json({
        success: true,
        message: `Password reset for ${user.name}`,
      });
    } catch (error) {
      next(error);
    }
  },
);

/**
 * @route   PATCH /api/users/:id
 * @desc    Update user profile (self or Admin)
 * @access  Self or Admin
 */
router.patch("/:id", async (req, res, next) => {
  try {
    if (!req.user.isSuperAdmin && req.user.id !== req.params.id) {
      return res.status(403).json({
        success: false,
        message: "Access denied: You can only update your own profile",
      });
    }

    const existing = isValidId(req.params.id)
      ? await prisma.user.findUnique({
          where: { id: req.params.id },
          select: { id: true },
        })
      : null;
    if (!existing) {
      return res.status(404).json({
        success: false,
        message: "User not found",
      });
    }

    const { name, avatarUrl } = req.body;
    if (
      name !== undefined &&
      (typeof name !== "string" || !name.trim() || name.length > 100)
    ) {
      return res.status(400).json({
        success: false,
        message: "Name must be 1 to 100 characters",
      });
    }
    if (avatarUrl !== undefined && typeof avatarUrl !== "string") {
      return res.status(400).json({
        success: false,
        message: "avatarUrl must be a string",
      });
    }
    const data = {};
    if (name !== undefined) data.name = name.trim();
    if (avatarUrl !== undefined) data.avatarUrl = avatarUrl;

    const user = await prisma.user.update({
      where: { id: existing.id },
      data,
    });

    res.json({
      success: true,
      data: {
        id: user.id,
        email: user.email,
        name: user.name,
        avatarUrl: user.avatarUrl,
        societyId: user.societyId,
      },
    });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
