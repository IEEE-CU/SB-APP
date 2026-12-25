const jwt = require("jsonwebtoken");
const { prisma } = require("../config/prisma");
const { isValidId } = require("../db/ids");
const { isTokenRevoked, JWT_ALGORITHM } = require("../utils/authTokens");
const { credentialFrom, csrfOk } = require("../utils/sessionCookie");
const requestContext = require("../utils/requestContext");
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
  const { active, chosen } = await selectAppointment(user.id, unitId);
  const branchWide = active.some(isBranchWide);
  if (unitId && !branchWide && !active.some((a) => unitOf(a) === unitId))
    return false;
  user.isSuperAdmin = Boolean(chosen && isSuper(chosen));
  user.hasActiveAppointment = Boolean(chosen);
  // societyId is always a plain id string (or null); the full record, when the caller
  // needs it, is on user.society.
  user.societyId = chosen?.societyId || null;
  user.society = chosen?.society || null;
  user.isUnitMember = chosen?.role?.level === "member";
  if (unitId && branchWide) user.selectedUnitId = unitId;
  return true;
};

// Paths (relative to the API root) usable while a password change is pending.
const MUST_CHANGE_ALLOWED = new Set([
  "/api/v1/auth/change-password",
  "/api/v1/auth/logout",
  "/api/v1/auth/me",
  "/api/v1/user/permissions",
]);

/**
 * Authentication middleware - verifies JWT token
 */
const authenticate = async (req, res, next) => {
  try {
    // Credential: Authorization header, or the browser's httpOnly session cookie.
    const { token, viaCookie } = credentialFrom(req);
    if (!token) {
      return res.status(401).json({
        success: false,
        message: "Access denied. No token provided.",
      });
    }
    // A cookie is sent by the browser on its own, so an unsafe request that relies on it
    // must carry the header only this app's frontend adds (CSRF defence).
    if (viaCookie && !csrfOk(req)) {
      return res.status(403).json({
        success: false,
        message: "Missing request header.",
      });
    }

    // Verify token (algorithm pinned: nothing but our own HS256 signature is accepted)
    const decoded = jwt.verify(token, process.env.JWT_SECRET, {
      algorithms: [JWT_ALGORITHM],
    });

    // Find user
    // A malformed id in a (validly signed) token is simply "no such user".
    const user = isValidId(decoded.id)
      ? await prisma.user.findUnique({
          where: { id: decoded.id },
          omit: { password: true },
        })
      : null;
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

    // An administrator-reset password must be replaced first: until then only the calls the
    // change-password screen needs are served.
    if (
      user.passwordMustChange &&
      !MUST_CHANGE_ALLOWED.has(req.baseUrl + req.path)
    ) {
      return res.status(403).json({
        success: false,
        code: "PASSWORD_CHANGE_REQUIRED",
        message: "You must choose a new password before continuing.",
      });
    }

    const header = String(req.headers["x-unit-id"] || "");
    // A supplied but malformed unit id is rejected; it must not fall back to the default unit.
    if (header && !isValidId(header)) {
      return res.status(403).json({
        success: false,
        code: "UNIT_NOT_ALLOWED",
        message: "You hold no current position in that unit.",
      });
    }
    const unitId = header;
    if (!(await applyUnit(user, unitId))) {
      return res.status(403).json({
        success: false,
        code: "UNIT_NOT_ALLOWED",
        message: "You hold no current position in that unit.",
      });
    }

    // Attach user to request
    req.user = user;
    requestContext.run({ userId: user.id, unitId }, () => next());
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
 * Society-level access guard
 * Ensures non-super-admin users can only access their own society's data
 */
// NOTE: on routes whose `:id` is NOT a society id (events, projects, calendar,
// reports) this guard cannot know the record's society, and with no society in the
// request it fills in the caller's own. Every such handler MUST load the record and
// compare its societyId to the caller's before acting. Do not rely on this alone.
const societyAccess = (req, res, next) => {
  if (!req.user) {
    return res.status(401).json({
      success: false,
      message: "Authentication required.",
    });
  }

  // Super admins have full access
  if (req.user.isSuperAdmin) {
    return next();
  }

  const userSocietyId = req.user.societyId;

  if (!userSocietyId) {
    return res.status(403).json({
      success: false,
      message: "Access restricted to your own society only.",
    });
  }

  // Get societyId from params, body, or query
  const societyId =
    req.params.societyId || req.body.societyId || req.query.societyId;

  // If no societyId specified, use user's own society
  if (!societyId) {
    req.body.societyId = req.user.societyId;
    return next();
  }

  if (String(societyId) !== userSocietyId) {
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

  // Super admins have full access (same policy as societyAccess)
  if (req.user.isSuperAdmin) {
    return next();
  }

  const targetSocietyId = req.params ? req.params[paramName] : undefined;

  if (typeof targetSocietyId !== "string" || targetSocietyId.trim() === "") {
    return res.status(400).json({
      success: false,
      message: "A valid society identifier is required.",
    });
  }

  const userSocietyId = req.user.societyId;

  if (!userSocietyId || targetSocietyId !== userSocietyId) {
    return res.status(403).json({
      success: false,
      message: "Access restricted to your own society only.",
    });
  }

  next();
};

/**
 * Admin-only middleware (requires super admin appointment)
 */
const adminOnly = (req, res, next) => {
  if (!req.user) {
    return res.status(401).json({
      success: false,
      message: "Authentication required.",
    });
  }

  if (!req.user.isSuperAdmin) {
    return res.status(403).json({
      success: false,
      message: "You do not have permission to perform this action.",
    });
  }

  next();
};

module.exports = {
  authenticate,
  societyAccess,
  societyAccessByParam,
  adminOnly,
};
