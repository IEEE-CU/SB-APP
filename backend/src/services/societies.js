"use strict";

const { Prisma } = require("@prisma/client");
const { prisma } = require("../config/prisma");
const { toApi } = require("../db/serialize");

// Embedded arrays became child tables; they come back in the order they were
// written (sortOrder, then insertion time, then id as a last tie-break).
const CHILD_ORDER = [{ sortOrder: "asc" }, { createdAt: "asc" }, { id: "asc" }];

const SOCIETY_INCLUDE = {
  officeBearers: { orderBy: CHILD_ORDER },
  members: { orderBy: CHILD_ORDER },
};

/** A child row as the API has always shown it: id + its own fields only. */
function childToApi(row) {
  // eslint-disable-next-line no-unused-vars
  const { societyId, sortOrder, createdAt, updatedAt, ...rest } = row;
  return toApi(rest);
}

/** A society row (loaded with SOCIETY_INCLUDE when it has children) as JSON. */
function societyToApi(row) {
  const { officeBearers, members, ...rest } = row;
  const out = toApi(rest);
  if (officeBearers) out.officeBearers = officeBearers.map(childToApi);
  if (members) out.members = members.map(childToApi);
  return out;
}

/**
 * Balance = budget + approved income - approved expense. Only APPROVED
 * transactions count (AUD-005). Exact decimal arithmetic; returns a number.
 */
function balanceFrom(budget, income, expense) {
  return new Prisma.Decimal(budget || 0)
    .plus(income || 0)
    .minus(expense || 0)
    .toNumber();
}

/** Approved income and expense totals for each given society, in one query. */
async function approvedTotals(societyIds, db = prisma) {
  if (societyIds.length === 0) return new Map();
  const rows = await db.transaction.groupBy({
    by: ["societyId", "type"],
    where: { societyId: { in: societyIds }, approvalStatus: "APPROVED" },
    _sum: { amount: true },
  });
  const totals = new Map();
  for (const r of rows) {
    const entry = totals.get(r.societyId) || { income: 0, expense: 0 };
    if (r.type === "INCOME") entry.income = r._sum.amount || 0;
    if (r.type === "EXPENSE") entry.expense = r._sum.amount || 0;
    totals.set(r.societyId, entry);
  }
  return totals;
}

async function calculateBalance(societyId, budget, db = prisma) {
  const totals = (await approvedTotals([societyId], db)).get(societyId);
  return balanceFrom(budget, totals && totals.income, totals && totals.expense);
}

module.exports = {
  CHILD_ORDER,
  SOCIETY_INCLUDE,
  childToApi,
  societyToApi,
  balanceFrom,
  approvedTotals,
  calculateBalance,
};
