"use strict";

/**
 * Browser session cookie.
 *
 * The signed-in browser holds its JWT only in an httpOnly cookie, so a script injected into
 * the page (XSS) cannot read it. SameSite=Strict keeps it off cross-site requests, and the
 * CSRF header rule in middleware/auth.js covers the rest. Scripts and tests may still send the
 * same JWT as `Authorization: Bearer`.
 */

const COOKIE_NAME = "sb_session";
// Sent by the frontend on every request; a cross-site form or image cannot add it.
const CSRF_HEADER = "x-requested-with";
const CSRF_VALUE = "sb-app";

/** Reads one cookie from a raw Cookie header without a dependency. */
function readCookie(header, name) {
  if (typeof header !== "string" || !header) return null;
  for (const part of header.split(";")) {
    const i = part.indexOf("=");
    if (i < 0) continue;
    if (part.slice(0, i).trim() !== name) continue;
    const raw = part.slice(i + 1).trim();
    try {
      return decodeURIComponent(raw) || null;
    } catch {
      return null;
    }
  }
  return null;
}

const maxAgeMs = () => {
  const v = process.env.JWT_EXPIRES_IN || "8h";
  const m = /^(\d+)\s*([smhd])?$/.exec(v);
  if (!m) return 8 * 3600 * 1000;
  const unit = { s: 1e3, m: 6e4, h: 36e5, d: 864e5 }[m[2] || "s"];
  return Number(m[1]) * unit;
};

const baseOptions = (req) => ({
  httpOnly: true,
  sameSite: "strict",
  // True behind HTTPS (req.secure honours X-Forwarded-Proto through the trusted proxy), so a
  // plain-HTTP local run still works.
  secure: Boolean(req && req.secure),
  path: "/",
});

function setSessionCookie(req, res, token) {
  res.cookie(COOKIE_NAME, token, { ...baseOptions(req), maxAge: maxAgeMs() });
}

function clearSessionCookie(req, res) {
  res.clearCookie(COOKIE_NAME, baseOptions(req));
}

/**
 * The credential on a request: the Authorization header wins, then the cookie.
 * `viaCookie` marks the browser path, which needs the CSRF header on unsafe methods.
 */
function credentialFrom(req) {
  const header = req.headers && req.headers.authorization;
  if (typeof header === "string" && header.startsWith("Bearer ")) {
    return { token: header.slice(7), viaCookie: false };
  }
  const cookie = readCookie(req.headers && req.headers.cookie, COOKIE_NAME);
  if (cookie) return { token: cookie, viaCookie: true };
  return { token: null, viaCookie: false };
}

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);
const csrfOk = (req) =>
  SAFE_METHODS.has(req.method) || req.headers[CSRF_HEADER] === CSRF_VALUE;

/**
 * Login and logout set or clear the browser's cookie, so a cross-site form must not be able to
 * call them. A browser always sends `Origin` on such a POST; when it is present the app header
 * is required too (a cross-site page cannot add it). Scripts send no Origin and are unaffected.
 */
const requireAppRequest = (req, res, next) => {
  if (req.headers.origin && req.headers[CSRF_HEADER] !== CSRF_VALUE) {
    return res
      .status(403)
      .json({ success: false, message: "Missing request header." });
  }
  return next();
};

module.exports = {
  COOKIE_NAME,
  requireAppRequest,
  CSRF_HEADER,
  CSRF_VALUE,
  readCookie,
  setSessionCookie,
  clearSessionCookie,
  credentialFrom,
  csrfOk,
};
