/**
 * Runs `job` on only one instance at a time. With Redis, the instance that wins SET NX runs it
 * and the others skip; the lock expires on its own, so a crashed instance cannot block it
 * forever. Without Redis there is only one instance, so it always runs.
 */
const { getRedis } = require("../config/redis");

async function runExclusive(name, ttlSeconds, job) {
  const redis = getRedis();
  if (!redis) return job();
  let acquired;
  try {
    acquired = await redis.set(`sb-app:lock:${name}`, "1", {
      NX: true,
      EX: ttlSeconds,
    });
  } catch {
    // Redis unreachable: skip rather than risk every instance running it.
    console.error(`Lock "${name}" skipped: Redis unreachable`);
    return undefined;
  }
  if (!acquired) return undefined;
  return job();
}

module.exports = { runExclusive };
