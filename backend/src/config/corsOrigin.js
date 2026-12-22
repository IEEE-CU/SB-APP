/**
 * Allowed browser origins for CORS and Socket.IO.
 *
 * FRONTEND_URL may hold one origin or a comma-separated list. In production it is required:
 * without it the server used to fall back to the localhost dev origins, which silently
 * accepted the wrong sites and rejected the real one. Outside production the dev origins
 * remain the fallback.
 */

const DEV_ORIGINS = [
  "http://localhost:5173",
  "http://localhost:5174",
  "http://localhost:5175",
  // the browser-spec harness serves the page from 127.0.0.1 (same site as its API)
  "http://127.0.0.1:5174",
];

/**
 * @param {string|undefined} raw FRONTEND_URL
 * @param {{ production?: boolean }} [options]
 * @returns {string[]}
 * @throws {Error} when production has no usable origin
 */
function parseFrontendOrigins(raw, { production = false } = {}) {
  const origins = String(raw ?? "")
    .split(",")
    .map((item) => item.trim().replace(/\/+$/, ""))
    .filter(Boolean);
  if (origins.length === 0) {
    if (production) {
      throw new Error(
        "FRONTEND_URL must be set in production (the site origin, e.g. https://example.org); the localhost fallback is only for development",
      );
    }
    return [...DEV_ORIGINS];
  }
  return origins;
}

module.exports = { parseFrontendOrigins, DEV_ORIGINS };
