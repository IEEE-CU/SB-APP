/**
 * Cache headers for API reads.
 *
 * The browser's HTTP cache keys on the URL only, while this API varies its answer by the
 * Authorization and x-unit-id headers and changes after every write. A max-age would
 * therefore risk showing one user's or unit's data to another, or stale data after an edit.
 * So reads are marked `private, no-cache`: the browser may keep a copy but must revalidate
 * it with the ETag Express already adds (a 304 sends no body), and shared proxies and CDNs
 * must not store it. `Vary` tells any cache that the answer depends on those two headers.
 * Fast repeat reads are served by the in-memory cache in the frontend (lib/apiCache.ts).
 */
function cacheHeaders(req, res, next) {
  if (req.method === "GET" || req.method === "HEAD") {
    res.set("Cache-Control", "private, no-cache");
    res.vary("Authorization");
    res.vary("x-unit-id");
  } else {
    res.set("Cache-Control", "no-store");
  }
  next();
}

module.exports = cacheHeaders;
