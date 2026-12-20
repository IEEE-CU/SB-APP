"use strict";

// Mongoose silently cast request values ("5" -> 5, "2026-01-01" -> Date); Prisma is strict
// about types. These keep the same tolerance for the cases that were always accepted, and
// pass anything else through unchanged so Prisma rejects it (the error handler answers 400).

/** "12" / 12 -> 12. Anything else is returned as it came. */
function toInt(value) {
  if (typeof value === "string" && /^-?\d+$/.test(value.trim()))
    return Number(value);
  return value;
}

/** An ISO string, a timestamp or a Date -> Date (possibly Invalid, which Prisma refuses). */
function toDate(value) {
  if (value instanceof Date) return value;
  if (typeof value === "string" || typeof value === "number")
    return new Date(value);
  return value;
}

module.exports = { toInt, toDate };
