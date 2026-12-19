/**
 * Optional shared state (Redis).
 *
 * With REDIS_URL unset the app behaves exactly as a single process: in-memory rate-limit
 * counters, in-memory permission cache, nothing shared. With REDIS_URL set, the pieces that
 * must agree between backend instances use Redis:
 *   - rate-limit counters             (middleware/rateLimiter.js)
 *   - Socket.IO event delivery        (server.js, @socket.io/redis-adapter)
 *   - permission-cache invalidation   (utils/invalidationBus.js, pub/sub)
 *   - "run once" locks for cron jobs  (utils/redisLock.js)
 *
 * The URL can contain a password, so it is never logged or echoed in an error.
 */
const { createClient } = require("redis");

let client = null;

function redisEnabled() {
  return (
    typeof process.env.REDIS_URL === "string" &&
    process.env.REDIS_URL.trim() !== ""
  );
}

function attach(redis, label) {
  let lastLogged = 0;
  redis.on("error", (err) => {
    // Reconnects are automatic; log at most once every 30 s so an outage is visible
    // without flooding the log.
    if (Date.now() - lastLogged > 30_000) {
      lastLogged = Date.now();
      console.error(`Redis (${label}) error: ${err.code || err.name}`);
    }
  });
  redis.connect().catch(() => {});
  return redis;
}

/** The shared command client, or null when Redis is not configured. */
function getRedis() {
  if (!redisEnabled()) return null;
  // While Redis is unreachable, commands must fail at once (disableOfflineQueue) instead of
  // queueing, and a command that never gets a reply must give up (socketTimeout). Otherwise
  // requests would hang rather than follow the limiters' fail-open / fail-closed choice.
  client ??= attach(
    createClient({
      url: process.env.REDIS_URL.trim(),
      disableOfflineQueue: true,
      socket: { socketTimeout: 5000 },
    }),
    "commands",
  );
  return client;
}

/** A separate connection (pub/sub needs its own), or null when Redis is not configured. */
function duplicateRedis(label) {
  const base = getRedis();
  return base ? attach(base.duplicate(), label) : null;
}

module.exports = { redisEnabled, getRedis, duplicateRedis };
