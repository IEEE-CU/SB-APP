const { prisma } = require("../../config/prisma");
const { toNumber } = require("../../db/serialize");

// AUD-013: the figures for the AI financial audit are read here, on the server, within the
// caller's scope. The client never supplies financial data or prompt text.
//
// D-B10 (data boundary): what leaves for Google is limited to society-level figures - name, short
// name, allocated budget and current balance - which is what the page sent before the audit moved
// to the server. Individual transactions (descriptions, categories, amounts, types) are never read
// into the prompt: this module does not query them, only sums the APPROVED ones into a balance.

const MAX_SOCIETIES = 100;
const MAX_TEXT = 100;

const clip = (value) =>
  String(value ?? "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, MAX_TEXT);

/**
 * @param {object} scopeFilter  {} for every society, or { id } for one (from attachScope("id"))
 * @param {string} [societyId]  a single society to audit (already authorized by the caller)
 * @returns {{ societies: Array<{name:string, shortName:string, budget:number, balance:number}> }}
 */
async function loadFinancialState(scopeFilter, societyId) {
  const where = societyId
    ? { id: societyId.toLowerCase() }
    : { ...scopeFilter };
  const societies = await prisma.society.findMany({
    where,
    orderBy: [{ name: "asc" }, { id: "asc" }],
    take: MAX_SOCIETIES,
  });
  if (societies.length === 0) return { societies: [] };

  // Only APPROVED transactions count towards a balance (AUD-005). Only the per-society sum is kept.
  const totals = await prisma.transaction.groupBy({
    by: ["societyId", "type"],
    where: {
      societyId: { in: societies.map((s) => s.id) },
      approvalStatus: "APPROVED",
    },
    _sum: { amount: true },
  });
  const net = new Map();
  for (const row of totals) {
    const sign = row.type === "INCOME" ? 1 : row.type === "EXPENSE" ? -1 : 0;
    net.set(
      row.societyId,
      (net.get(row.societyId) || 0) + sign * toNumber(row._sum.amount || 0),
    );
  }

  return {
    societies: societies.map((s) => ({
      name: clip(s.name),
      shortName: clip(s.shortName || s.name.slice(0, 4)),
      budget: toNumber(s.budget) || 0,
      balance: (toNumber(s.budget) || 0) + (net.get(s.id) || 0),
    })),
  };
}

function buildPrompt({ societies }, single) {
  if (single) {
    const soc = societies[0];
    return `
      As a professional financial auditor for IEEE, analyze the financial health of the "${soc.name}" (${soc.shortName}) society:
      Allocated Budget: ₹${soc.budget}
      Current Balance: ₹${soc.balance}

      Provide a concise report (max 200 words) for the Society Chair on:
      1. Their specific financial standing and budget utilization.
      2. Suggestions for improving their technical activity outreach within their remaining budget.
      3. One specific area where they could optimize costs, based on how much of the budget is already used.
    `;
  }
  const totalBalance = societies.reduce((acc, s) => acc + s.balance, 0);
  const totalBudget = societies.reduce((acc, s) => acc + s.budget, 0);
  const lines = societies
    .map(
      (s) =>
        `${s.shortName}: Budget ₹${s.budget}, Spent ₹${s.budget - s.balance}`,
    )
    .join(", ");
  return `
      As a professional financial auditor for IEEE, analyze this IEEE Student Branch financial data:
      Total Budget: ₹${totalBudget}
      Total Current Balance: ₹${totalBalance}
      Society Details: ${lines}

      Provide a concise report (max 200 words) on:
      1. Overall financial health of the entire Student Branch.
      2. Any society that is overspending or underutilizing budget significantly.
      3. Three actionable recommendations to optimize the remaining budget for upcoming technical events.
    `;
}

module.exports = { loadFinancialState, buildPrompt };
