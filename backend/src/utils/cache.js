/**
 * A minimal, dependency-free TTL cache. The app runs as a single process
 * by design (see config/clusterMode.js), so an in-process Map is sufficient -
 * no external cache store is needed.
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
