"use strict";

// Money columns are numeric(14,2): at most 12 digits before the point and 2
// after. Mongo stored any JS number, so 10.005 or 1e30 were "valid"; here a
// value the column cannot hold exactly is a client error, never a silent round.

const { Prisma } = require("@prisma/client");

const MAX_ABS = new Prisma.Decimal("999999999999.99");

/**
 * Parses a request value into a Prisma Decimal, or returns null when it is not
 * a finite amount with at most two decimal places that fits the column.
 * Accepts numbers and plain numeric strings ("12", "12.5"); rejects everything
 * else (objects, arrays, booleans, "1e3", "abc", NaN, Infinity).
 */
function parseMoney(value, { allowNegative = false } = {}) {
  let text;
  if (typeof value === "number") {
    if (!Number.isFinite(value)) return null;
    text = String(value);
  } else if (typeof value === "string") {
    text = value.trim();
  } else {
    return null;
  }
  if (!/^-?\d+(\.\d{1,2})?$/.test(text)) return null;
  const amount = new Prisma.Decimal(text);
  if (!allowNegative && amount.isNegative()) return null;
  if (amount.abs().greaterThan(MAX_ABS)) return null;
  return amount;
}

module.exports = { parseMoney, MAX_ABS };
