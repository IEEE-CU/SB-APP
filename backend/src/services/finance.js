"use strict";

const { toApi } = require("../db/serialize");
const { ValidationError } = require("../db/validation");
const { parseMoney } = require("../db/money");

// What a transaction response carries for its society and approver (the fields the
// API has always populated).
const TRANSACTION_INCLUDE = {
  society: { select: { id: true, name: true, shortName: true } },
  approvedBy: { select: { id: true, name: true } },
};

// Columns that were simply absent from the JSON when never set. (approvedBy always
// appeared, as null, so it is not in this list.)
const OPTIONAL = [
  "attachmentUrl",
  "notes",
  "createdById",
  "decidedById",
  "decidedAt",
  "reversalOfId",
];

/**
 * A transaction row as the API has always returned it: `societyId` and
 * `approvedBy` are the populated records, creator/decider/reversal are plain ids,
 * unset optional fields are omitted, money is a number.
 */
function transactionToApi(row) {
  const {
    society,
    approvedBy,
    approvedById,
    societyId,
    createdById,
    decidedById,
    reversalOfId,
    ...rest
  } = row;
  const out = toApi(rest);
  out.societyId = society || societyId;
  out.approvedBy = approvedBy !== undefined ? approvedBy : approvedById || null;
  if (createdById) out.createdBy = createdById;
  if (decidedById) out.decidedBy = decidedById;
  if (reversalOfId) out.reversalOf = reversalOfId;
  if (out.editedByIds && !out.editedByIds.length) delete out.editedByIds;
  for (const field of OPTIONAL) {
    if (out[field] === null || out[field] === undefined) delete out[field];
  }
  return out;
}

/**
 * Validates a client-supplied amount. Messages follow the ones the API has always
 * sent; anything the column cannot hold exactly is refused rather than rounded.
 */
function requireAmount(value) {
  if (value === undefined || value === null || value === "") {
    throw new ValidationError(["Amount is required"]);
  }
  const parsed = parseMoney(value, { allowNegative: true });
  if (parsed === null) {
    throw new ValidationError([
      "Amount must be a number with at most two decimal places",
    ]);
  }
  if (parsed.isNegative()) {
    throw new ValidationError(["Amount cannot be negative"]);
  }
  return parsed;
}

module.exports = { TRANSACTION_INCLUDE, transactionToApi, requireAmount };
