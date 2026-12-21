"use strict";

// Ids are UUIDs (column type uuid). Postgres rejects a malformed value with an
// error instead of returning no rows, so every route that takes an id from the
// client checks it here first and answers 400/404 itself. This replaces
// mongoose.isValidObjectId.
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

// Lowercase only, on purpose: ids compared as strings (self checks, cache keys) must have exactly
// one spelling. Postgres and crypto.randomUUID() both produce lowercase.
function isValidId(value) {
  return typeof value === "string" && UUID_PATTERN.test(value);
}

module.exports = { isValidId, UUID_PATTERN };
