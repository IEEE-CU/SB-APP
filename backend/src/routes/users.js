const express = require("express");
const User = require("../models/User");
const { authenticate, adminOnly } = require("../middleware/auth");
const { authLimiter } = require("../middleware/rateLimiter");
const { disconnectUserSockets } = require("../services/presenceService");

const router = express.Router();

// All routes require authentication
router.use(authenticate);

/**
 * @route   GET /api/users
 * @desc    Get all users
 * @access  Admin only
 */
router.get("/", adminOnly, async (req, res, next) => {
  try {
    const users = await User.find()
      .populate("societyId", "name shortName")
      .sort({ name: 1 });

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
    const user = await User.findById(req.params.id).populate(
      "societyId",
      "name shortName",
    );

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

      const user = await User.findById(req.params.id);
      if (!user) {
        return res.status(404).json({
          success: false,
          message: "User not found",
        });
      }

      // The save stamps passwordChangedAt: every token issued to this user before now is
      // refused, and their live sockets are closed (only after the new password is stored).
      user.password = newPassword;
      await user.save();
      try {
        const io =
          req.app && typeof req.app.get === "function"
            ? req.app.get("io")
            : null;
        if (io) disconnectUserSockets(io, user._id);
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
    if (!req.user.isSuperAdmin && req.user._id.toString() !== req.params.id) {
      return res.status(403).json({
        success: false,
        message: "Access denied: You can only update your own profile",
      });
    }

    const user = await User.findById(req.params.id);
    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User not found",
      });
    }

    const { name, avatarUrl } = req.body;
    if (name !== undefined) user.name = name;
    if (avatarUrl !== undefined) user.avatarUrl = avatarUrl;

    await user.save();

    res.json({
      success: true,
      data: {
        id: user._id,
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
