"use strict";

const { prisma } = require("../config/prisma");
const { isGrantingLevel } = require("../middleware/rbac");
const { resolvePermissions } = require("./resolvePermissions");
const { visibleSocietyId } = require("../utils/societyScope");
const { startOfToday } = require("../utils/branchDay");
const { termOf, currentTerm, termRange, parseTerm } = require("../utils/term");
const { contextFor, visibleWhere } = require("./tasks/access");

// An archived event is one that already took place.
const HELD = ["COMPLETED", "ARCHIVED"];

/** Every term from the first one with anything in it up to the current one, newest first. */
async function termList(ids) {
  const where = { societyId: { in: ids } };
  const [event, spend, term] = await Promise.all([
    prisma.event.aggregate({ where, _min: { date: true } }),
    prisma.transaction.aggregate({ where, _min: { date: true } }),
    prisma.societyTerm.findFirst({
      where,
      orderBy: { academicYear: "asc" },
      select: { academicYear: true },
    }),
  ]);
  const current = currentTerm();
  const first = Math.min(
    current,
    ...[event._min.date, spend._min.date].filter(Boolean).map(termOf),
    ...(term ? [parseTerm(term.academicYear.slice(0, 4)) ?? current] : []),
  );
  return Array.from({ length: current - first + 1 }, (_, i) => current - i);
}

/**
 * One line per unit the caller may see: events held, reports waiting for approval, overdue
 * tasks, and money spent against the budget. A figure the caller may not read is null, never
 * zero: reports and money are read by administrators and by the unit's own people with that
 * permission, as on the reports and finance pages; tasks as on the task pages.
 *
 * `query.term` (a starting year) limits events and money to that term. Reports waiting and
 * overdue tasks are what is outstanding today, whatever the term.
 */
async function societyOverview(user, query = {}) {
  // "current", a starting year, or anything else for all time
  const term = query.term === "current" ? currentTerm() : parseTerm(query.term);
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
  const tasks = await contextFor(user);
  const inTerm = term === null ? {} : { date: termRange(term) };

  const [held, pending, spent, overdue, allocated, terms] = await Promise.all([
    prisma.event.groupBy({
      by: ["societyId"],
      where: { societyId: { in: ids }, status: { in: HELD }, ...inTerm },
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
        ...inTerm,
      },
      _sum: { amount: true },
    }),
    prisma.task.groupBy({
      by: ["societyId"],
      where: {
        AND: [
          visibleWhere(tasks),
          {
            societyId: { in: ids },
            isPrivate: false,
            status: { category: "open" },
            dueDate: { lt: startOfToday() },
          },
        ],
      },
      _count: { _all: true },
    }),
    term === null
      ? []
      : prisma.societyTerm.findMany({
          where: {
            societyId: { in: ids.filter(seesFinance) },
            // written "2026-2027" or "2026-27"; the full form wins if both exist
            academicYear: {
              in: [
                `${term}-${term + 1}`,
                `${term}-${String((term + 1) % 100).padStart(2, "0")}`,
              ],
            },
          },
          // "2026-2027" after "2026-27" for some years and before it for others
          select: {
            societyId: true,
            academicYear: true,
            allocatedBudget: true,
          },
        }),
    termList(ids),
  ]);
  const of = (rows, id) => rows.find((r) => r.societyId === id);

  // A term's own budget, or for the current term without one, the society's.
  // A budget is for one term: all time has none to measure the spending against.
  const budgetOf = (society) => {
    if (term === null) return null;
    const own =
      allocated.find(
        (a) =>
          a.societyId === society.id &&
          a.academicYear === `${term}-${term + 1}`,
      ) ?? of(allocated, society.id);
    if (own) return Number(own.allocatedBudget);
    return term === currentTerm() ? Number(society.budget) : 0;
  };

  return {
    term,
    terms,
    rows: societies.map(({ budget, ...s }) => ({
      ...s,
      eventsHeld: of(held, s.id)?._count._all ?? 0,
      reportsPending: seesReports(s.id)
        ? (of(pending, s.id)?._count._all ?? 0)
        : null,
      overdueTasks: tasks.canRead(s.id)
        ? (of(overdue, s.id)?._count._all ?? 0)
        : null,
      budget: seesFinance(s.id) ? budgetOf({ ...s, budget }) : null,
      spent: seesFinance(s.id)
        ? Number(of(spent, s.id)?._sum.amount ?? 0)
        : null,
    })),
  };
}

module.exports = { societyOverview, HELD };
