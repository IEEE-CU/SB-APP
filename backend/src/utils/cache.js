/**
 * A minimal, dependency-free in-process TTL cache. Entries are per instance; when REDIS_URL is
 * set, callers that must stay consistent across instances (see services/resolvePermissions.js)
 * tell the other instances to drop their copies through utils/invalidationBus.js.
 */
class TtlCache {
  constructor(defaultTtlMs) {
    this.defaultTtlMs = defaultTtlMs;
    this.store = new Map();
  }

  get(key) {
    const entry = this.store.get(key);
    if (!entry) return undefined;
    if (Date.now() - entry.timestamp >= entry.ttlMs) {
      this.store.delete(key);
      return undefined;
    }
    return entry.value;
  }

  set(key, value, ttlMs = this.defaultTtlMs) {
    this.store.set(key, { value, timestamp: Date.now(), ttlMs });
  }

  invalidate(key) {
    this.store.delete(key);
  }

  /** Removes every entry whose key starts with `prefix`. */
  invalidatePrefix(prefix) {
    for (const key of this.store.keys())
      if (key.startsWith(prefix)) this.store.delete(key);
  }

  clear() {
    this.store.clear();
  }
}

module.exports = { TtlCache };
