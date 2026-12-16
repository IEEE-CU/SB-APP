const jwt = require("jsonwebtoken");
const User = require("../models/User");
const { isTokenRevoked } = require("../utils/authTokens");
const requestContext = require("../utils/requestContext");
const { resolvePermissions } = require("../services/resolvePermissions");
const {
  selectAppointment,
  isSuper,
  isBranchWide,
  unitOf,
} = require("../services/appointments");

/**
 * Applies the unit the caller chose (header x-unit-id) to this request only; the
 * user record is never saved with these values. Returns false when the caller
 * asked for a unit they hold no current position in.
 */
const applyUnit = async (user, unitId) => {
  const { managed, active, chosen } = await selectAppointment(user._id, unitId);
  if (!managed) {
    if (!unitId) return true;
    if (user.role === "ADMIN") {
      user.selectedUnitId = unitId;
      return true;
    }
    if (unitId === String(user.societyId?._id || user.societyId || ""))
      return true;
    const { scope } = await resolvePermissions(user._id);
    if (scope.type !== "student_branch" && scope.type !== "global")
      return false;
    user.selectedUnitId = unitId;
    return true;
  }
  const branchWide = active.some(isBranchWide);
  if (unitId && !branchWide && !active.some((a) => unitOf(a) === unitId))
    return false;
  user.role = !chosen ? "NONE" : isSuper(chosen) ? "ADMIN" : "OFFICE_BEARER";
  user.societyId = chosen?.society || null;
  user.isUnitMember = chosen?.role?.level === "member";
  if (unitId && branchWide) user.selectedUnitId = unitId;
  return true;
};

/**
 * Authentication middleware - verifies JWT token
 */
const authenticate = async (req, res, next) => {
  try {
    // Get token from header
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      return res.status(401).json({
        success: false,
        message: "Access denied. No token provided.",
      });
    }

    const token = authHeader.split(" ")[1];

    // Verify token
    const decoded = jwt.verify(token, process.env.JWT_SECRET);

    // Find user
    const user = await User.findById(decoded.id).populate("societyId");
    if (!user) {
      return res.status(401).json({
        success: false,
        message: "Invalid token. User not found.",
      });
    }

    // A password change or reset ends every session issued before it
    if (isTokenRevoked(decoded, user)) {
      return res.status(401).json({
        success: false,
        message: "Session ended. Please sign in again.",
      });
    }

    const header = String(req.headers["x-unit-id"] || "");
    const unitId = /^[0-9a-fA-F]{24}$/.test(header) ? header : "";
    if (!(await applyUnit(user, unitId))) {
      return res.status(403).json({
        success: false,
        message: "You hold no current position in that unit.",
      });
    }

    // Attach user to request
    req.user = user;
    requestContext.run({ userId: String(user._id), unitId }, () => next());
  } catch (error) {
    if (error.name === "JsonWebTokenError") {
      return res.status(401).json({
        success: false,
        message: "Invalid token.",
      });
    }
    if (error.name === "TokenExpiredError") {
      return res.status(401).json({
        success: false,
        message: "Token expired.",
      });
    }
    return res.status(500).json({
      success: false,
      message: "Internal server error.",
    });
  }
};

/**
 * Role-based authorization middleware
 * @param {...string} allowedRoles - Roles allowed to access the route
 */
const authorize = (...allowedRoles) => {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({
        success: false,
        message: "Authentication required.",
      });
    }

    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).json({
        success: false,
        message: "You do not have permission to perform this action.",
      });
    }

    next();
  };
};

/**
 * Society-level access guard
 * Ensures Office Bearers can only access their own society's data
 */
const societyAccess = (req, res, next) => {
  if (!req.user) {
    return res.status(401).json({
      success: false,
      message: "Authentication required.",
    });
  }

  // Admins have full access
  if (req.user.role === "ADMIN") {
    return next();
  }

  // Get societyId from params, body, or query
  const societyId =
    req.params.societyId || req.body.societyId || req.query.societyId;

  // If no societyId specified, use user's own society
  if (!societyId) {
    req.body.societyId = req.user.societyId?._id || req.user.societyId;
    return next();
  }

  // Check if user belongs to the society
  const userSocietyId =
    req.user.societyId?._id?.toString() || req.user.societyId?.toString();

  if (societyId.toString() !== userSocietyId) {
    return res.status(403).json({
      success: false,
      message: "Access restricted to your own society only.",
    });
  }

  next();
};

/**
 * Society-level access guard for routes whose URL names the target society in
 * a specific route parameter (e.g. `/societies/:id/members`).
 *
 * `societyAccess` only understands `:societyId`, and falls back to the
 * caller's own society when none is supplied. On routes that declare the
 * society as `:id` that fallback silently authorized access to any society, so
 * those routes use this guard instead. It is opt-in per route because on other
 * routers `:id` is a resource id (event, project, transaction, ...), not a
 * society.
 *
 * Fails closed: the route parameter is the only source of the target society
 * (body/query are ignored and never written to), and a missing or malformed
 * value is rejected rather than replaced by the caller's society.
 *
 * @param {string} paramName - Route parameter that holds the society id
 */
const societyAccessByParam = (paramName) => (req, res, next) => {
  if (!req.user) {
    return res.status(401).json({
      success: false,
      message: "Authentication required.",
    });
  }

  // Admins have full access (same policy as societyAccess)
  if (req.user.role === "ADMIN") {
    return next();
  }

  const targetSocietyId = req.params ? req.params[paramName] : undefined;

  if (typeof targetSocietyId !== "string" || targetSocietyId.trim() === "") {
    return res.status(400).json({
      success: false,
      message: "A valid society identifier is required.",
    });
  }

  const userSocietyId =
    req.user.societyId?._id?.toString() || req.user.societyId?.toString();

  if (!userSocietyId || targetSocietyId !== userSocietyId) {
    return res.status(403).json({
      success: false,
      message: "Access restricted to your own society only.",
    });
  }

  next();
};

/**
 * Admin-only middleware
 */
const adminOnly = authorize("ADMIN");

/**
 * Office Bearer or Admin middleware
 */
const officeBearerOrAdmin = authorize("ADMIN", "OFFICE_BEARER");

module.exports = {
  authenticate,
  authorize,
  societyAccess,
  societyAccessByParam,
  adminOnly,
  officeBearerOrAdmin,
};
