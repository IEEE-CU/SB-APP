"use strict";

const { prisma } = require("../config/prisma");
const { isGrantingLevel } = require("../middleware/rbac");
const { resolvePermissions } = require("./resolvePermissions");
const { visibleSocietyId } = require("../utils/societyScope");

// An archived event is one that already took place.
const HELD = ["COMPLETED", "ARCHIVED"];

/**
 * One line per unit the caller may see: events held, reports waiting for approval, and
 * money spent against the budget. A figure the caller may not read is null, never zero:
 * reports and money are read by administrators and by the unit's own people with that
 * permission, as on the reports and finance pages.
 */
async function societyOverview(user) {
  const only = await visibleSocietyId(user);
  const societies = await prisma.society.findMany({
    where: only ? { id: only } : { isActive: true },
    select: { id: true, name: true, shortName: true, budget: true },
    orderBy: [{ name: "asc" }, { id: "asc" }],
  });
  const ids = societies.map((s) => s.id);
  const { permissions } = await resolvePermissions(user.id);
  const readable = (key) => {
    const granted = isGrantingLevel(permissions[key]);
    return (id) =>
      Boolean(user.isSuperAdmin) || (granted && user.societyId === id);
  };
  const seesReports = readable("reports:view");
  const seesFinance = readable("finance:view");

  const [held, pending, spent] = await Promise.all([
    prisma.event.groupBy({
      by: ["societyId"],
      where: { societyId: { in: ids }, status: { in: HELD } },
      _count: { _all: true },
    }),
    prisma.projectReport.groupBy({
      by: ["societyId"],
      where: {
        societyId: { in: ids.filter(seesReports) },
        status: "SUBMITTED",
      },
      _count: { _all: true },
    }),
    prisma.transaction.groupBy({
      by: ["societyId"],
      where: {
        societyId: { in: ids.filter(seesFinance) },
        type: "EXPENSE",
        approvalStatus: "APPROVED",
      },
      _sum: { amount: true },
    }),
  ]);
  const of = (rows, id) => rows.find((r) => r.societyId === id);

  return societies.map(({ budget, ...s }) => ({
    ...s,
    eventsHeld: of(held, s.id)?._count._all ?? 0,
    reportsPending: seesReports(s.id)
      ? (of(pending, s.id)?._count._all ?? 0)
      : null,
    budget: seesFinance(s.id) ? Number(budget) : null,
    spent: seesFinance(s.id) ? Number(of(spent, s.id)?._sum.amount ?? 0) : null,
  }));
}

module.exports = { societyOverview };
