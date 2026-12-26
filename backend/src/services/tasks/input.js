"use strict";

// Request values are checked for type here, before they reach Prisma: an object such as
// { set: "x" } would otherwise be read as a write operator, not a value.

const { isValidId } = require("../../db/ids");
const { ServiceError } = require("../serviceError");

const PRIORITIES = ["LOW", "MEDIUM", "HIGH", "URGENT"];
const CATEGORIES = ["open", "done", "cancelled"];

const fail = (message) => new ServiceError(400, message);

const bodyOf = (req) =>
  req.body && typeof req.body === "object" && !Array.isArray(req.body)
    ? req.body
    : {};

const has = (body, key) => body[key] !== undefined;

/** A trimmed string no longer than `max`; `required` refuses an empty one. */
function text(value, field, max, { required = false } = {}) {
  if (typeof value !== "string") throw fail(`${field} must be a string`);
  // A null byte cannot be stored in a Postgres text column.
  const out = value.replace(/\0/g, "").trim();
  if (required && !out) throw fail(`${field} is required`);
  if (out.length > max)
    throw fail(`${field} must be at most ${max} characters`);
  return out;
}

function id(value, field) {
  if (typeof value !== "string" || !isValidId(value))
    throw fail(`${field} must be a valid id`);
  return value.toLowerCase();
}

/** An id, or null for "none" (null or an empty string). */
const optionalId = (value, field) =>
  value === null || value === "" ? null : id(value, field);

function idList(value, field, max) {
  if (value === null) return [];
  if (!Array.isArray(value) || value.length > max)
    throw fail(`${field} must be a list of at most ${max} ids`);
  return [...new Set(value.map((v) => id(v, field)))];
}

function bool(value, field) {
  if (typeof value !== "boolean") throw fail(`${field} must be true or false`);
  return value;
}

function oneOf(value, field, allowed) {
  if (!allowed.includes(value))
    throw fail(`${field} must be one of ${allowed.join(", ")}`);
  return value;
}

/** "2026-03-01" or an ISO date-time; null or "" clears it. Impossible days are refused. */
function date(value, field) {
  if (value === null || value === "") return null;
  const match =
    typeof value === "string" &&
    /^(\d{4})-(\d{2})-(\d{2})(T[\d:.]+(Z|[+-]\d{2}:?\d{2})?)?$/.exec(value);
  if (match) {
    const [, year, month, day] = match.map(Number);
    const check = new Date(Date.UTC(year, month - 1, day));
    const parsed = new Date(value);
    if (
      year >= 2000 &&
      year <= 2100 &&
      check.getUTCMonth() === month - 1 &&
      check.getUTCDate() === day &&
      !Number.isNaN(parsed.getTime())
    )
      return parsed;
  }
  throw fail(`${field} must be a valid date`);
}

function color(value) {
  if (typeof value !== "string" || !/^#[0-9a-f]{6}$/i.test(value))
    throw fail("color must look like #1a2b3c");
  return value.toLowerCase();
}

module.exports = {
  PRIORITIES,
  CATEGORIES,
  fail,
  bodyOf,
  has,
  text,
  id,
  optionalId,
  idList,
  bool,
  oneOf,
  date,
  color,
};
