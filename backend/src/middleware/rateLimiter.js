const rateLimit = require("express-rate-limit");
const { ipKeyGenerator } = require("express-rate-limit");
const jwt = require("jsonwebtoken");
const { RedisStore } = require("rate-limit-redis");
const { getRedis } = require("../config/redis");
const { credentialFrom } = require("../utils/sessionCookie");
const { JWT_ALGORITHM } = require("../utils/authTokens");

/**
 * With REDIS_URL set, counters live in Redis so every backend instance shares them; without
 * it each limiter keeps its own in-memory counters.
 *
 * If Redis is unreachable: the general limiter lets requests through (failOpen), so a Redis
 * outage does not take the whole API down. Login, registration and AI fail closed: the request
 * errors instead, because letting it through would remove brute-force protection, or open paid
 * AI calls to unlimited use, exactly when the limiter can be attacked. Redis runs with maxmemory-policy noeviction so counters are
 * never silently dropped under memory pressure.
 */
function sharedStore(prefix, { failOpen }) {
  const redis = getRedis();
  if (!redis) return {};
  return {
    store: new RedisStore({
      prefix: `sb-app:rl:${prefix}:`,
      sendCommand: (...args) => redis.sendCommand(args),
    }),
    passOnStoreError: failOpen,
  };
}

/**
 * The account behind a request, taken from its bearer token. The signature is verified
 * (a cheap HMAC, no database call) so a client cannot pick its own bucket by sending a
 * made-up token; anything that does not verify counts as anonymous and is limited by IP.
 */
function accountOf(req) {
  const { token } = credentialFrom(req);
  if (!token) return null;
  try {
    const { id } = jwt.verify(token, process.env.JWT_SECRET, {
      algorithms: [JWT_ALGORITHM],
    });
    return typeof id === "string" && id ? id : null;
  } catch {
    return null;
  }
}

const ANONYMOUS_MAX =
  Number.parseInt(process.env.RATE_LIMIT_ANON_MAX ?? "", 10) || 300;
const ACCOUNT_MAX =
  Number.parseInt(process.env.RATE_LIMIT_ACCOUNT_MAX ?? "", 10) || 600;

/**
 * General API limiter - applied to every request.
 *
 * Signed-in traffic is counted per ACCOUNT, so students sharing one college network
 * address do not use up each other's allowance. Traffic with no valid token (login,
 * registration, bots) is counted per IP and has a lower ceiling. Login and password
 * endpoints also have the much stricter per-IP authLimiter below.
 *
 * Note: uses the default in-memory store, which is per-process. If this app is
 * ever scaled across multiple machines, swap the store for a shared one
 * (e.g. rate-limit-redis) so limits are enforced consistently across instances.
 */
const generalLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  limit: (req) => (accountOf(req) ? ACCOUNT_MAX : ANONYMOUS_MAX),
  keyGenerator: (req) => {
    const account = accountOf(req);
    return account ? `user:${account}` : `ip:${ipKeyGenerator(req.ip)}`;
  },
  ...sharedStore("general", { failOpen: true }),
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: "Too many requests. Please try again later.",
  },
});

/**
 * Strict limiter for authentication endpoints (login, password change/reset).
 * Keyed by IP, small window, low ceiling to blunt credential-stuffing/brute force.
 */
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  skipSuccessfulRequests: true,
  ...sharedStore("auth", { failOpen: false }),
  message: {
    success: false,
    message: "Too many attempts. Please try again in 15 minutes.",
  },
});

/**
 * Per-ACCOUNT limit on failed sign-ins, on top of the per-IP authLimiter: a botnet that
 * rotates addresses still hits this ceiling for the one account it is guessing. Only failures
 * count (a correct password never uses it up). The trade-off is that someone can lock a known
 * address out for up to 15 minutes by failing on purpose; the owner can still reach the
 * account again after the window, and an administrator can reset the password.
 */
const loginAccountLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  skipSuccessfulRequests: true,
  ...sharedStore("login-account", { failOpen: false }),
  keyGenerator: (req) => {
    const email = req.body && req.body.email;
    return typeof email === "string" && email.trim()
      ? `acct:${email.trim().toLowerCase().slice(0, 254)}`
      : `ip:${ipKeyGenerator(req.ip)}`;
  },
  message: {
    success: false,
    message: "Too many attempts. Please try again in 15 minutes.",
  },
});

/**
 * Limiter for account registration. Unlike authLimiter it counts successful
 * requests too, since each signup costs a bcrypt hash and a DB write.
 */
const registrationLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 10,
  ...sharedStore("registration", { failOpen: false }),
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: "Too many registration attempts. Please try again in 15 minutes.",
  },
});

/**
 * AI audit limiter (AUD-013). Each request is a paid call to Gemini, so it is limited per
 * signed-in user (not per address) on top of the general limiter. Mounted after the
 * permission check, so refused requests do not use it up.
 */
const aiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  ...sharedStore("ai", { failOpen: false }),
  keyGenerator: (req) => String(req.user && req.user.id),
  message: {
    success: false,
    message: "Too many AI audit requests. Please try again later.",
  },
});

module.exports = {
  generalLimiter,
  authLimiter,
  loginAccountLimiter,
  registrationLimiter,
  aiLimiter,
};
