/**
 * Tells every backend instance to drop cached entries. Each instance keeps its own fast
 * in-process cache; when one changes a role or appointment it publishes here and the others
 * drop the same entries. Without REDIS_URL this does nothing (a single process has no peers).
 */
const crypto = require("node:crypto");
const { duplicateRedis, getRedis } = require("../config/redis");

const CHANNEL = "sb-app:cache-invalidate";
const instanceId = crypto.randomUUID();
const handlers = new Map(); // namespace -> (message) => void
let subscribed = false;

function ensureSubscribed() {
  if (subscribed) return;
  const sub = duplicateRedis("subscriber");
  if (!sub) return;
  subscribed = true;
  sub
    .subscribe(CHANNEL, (raw) => {
      try {
        const message = JSON.parse(raw);
        if (message.from === instanceId) return; // already applied locally
        handlers.get(message.ns)?.(message);
      } catch {
        // ignore a malformed message
      }
    })
    .catch(() => {
      subscribed = false;
    });
}

/** Registers how this instance applies a message for `ns`. */
function onInvalidate(ns, handler) {
  handlers.set(ns, handler);
  ensureSubscribed();
}

/** Tells the other instances about an invalidation done here. Never throws. */
function publishInvalidate(ns, message) {
  const redis = getRedis();
  if (!redis) return;
  redis
    .publish(CHANNEL, JSON.stringify({ ...message, ns, from: instanceId }))
    .catch(() => {});
}

module.exports = { onInvalidate, publishInvalidate };
