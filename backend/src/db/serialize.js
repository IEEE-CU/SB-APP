"use strict";

// Keeps API responses identical to the MongoDB era:
//   - money columns are Prisma Decimal objects; clients expect JSON numbers
//   - Date objects serialise to ISO strings through JSON.stringify as before
//   - password hashes and passwordChangedAt never leave the server

const { Prisma } = require("@prisma/client");

function isDecimal(value) {
  return Prisma.Decimal.isDecimal(value);
}

/** Decimal -> number; null/undefined pass through. */
function toNumber(value) {
  if (value === null || value === undefined) return value;
  return isDecimal(value) ? value.toNumber() : Number(value);
}

/**
 * Recursively converts Decimal values to numbers and strips fields that must
 * never be sent to a client. Plain objects and arrays are copied, Dates kept.
 */
const PRIVATE_FIELDS = new Set(["password", "passwordChangedAt"]);

function toApi(value) {
  if (value === null || value === undefined) return value;
  if (isDecimal(value)) return value.toNumber();
  if (value instanceof Date) return value;
  if (Array.isArray(value)) return value.map(toApi);
  if (typeof value === "object") {
    const out = {};
    for (const [key, inner] of Object.entries(value)) {
      if (PRIVATE_FIELDS.has(key)) continue;
      out[key] = toApi(inner);
    }
    return out;
  }
  return value;
}

module.exports = { toApi, toNumber, isDecimal };
