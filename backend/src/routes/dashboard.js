const express = require("express");
const { Prisma } = require("@prisma/client");
const { prisma } = require("../config/prisma");
const { toApi } = require("../db/serialize");
const { isValidId } = require("../db/ids");
const { todayBegan } = require("../utils/branchDay");
const {
  authenticate,
  societyAccess,
  adminOnly,
} = require("../middleware/auth");
const { isGrantingLevel } = require("../middleware/rbac");
const { resolvePermissions } = require("../services/resolvePermissions");
const {
  SOCIETY_INCLUDE,
  societyToApi,
  balanceFrom,
} = require("../services/societies");
const {
  transactionToApi,
  TRANSACTION_INCLUDE,
} = require("../services/finance");
const { EVENT_INCLUDE, eventToApi } = require("../services/events");
const { PROJECT_INCLUDE, projectToApi } = require("../services/projects");
const { invalidId } = require("../utils/http");
const { societyOverview } = require("../services/societyOverview");

const router = express.Router();

// All routes require authentication
router.use(authenticate);

const SOCIETY_SELECT = { select: { id: true, name: true, shortName: true } };

/** A calendar row with its society, as the calendar route returns it. */
function calendarToApi(row) {
  const { society, societyId, ...rest } = row;
  return { ...toApi(rest), societyId: society || societyId };
}

const upcomingWhere = (extra = {}) => ({
  ...extra,
  date: { gte: todayBegan() },
  status: { not: "CANCELLED" },
});

/** Approved income / expense totals and counts, optionally for one society. */
async function approvedStats(societyId) {
  const rows = await prisma.transaction.groupBy({
    by: ["type"],
    where: { approvalStatus: "APPROVED", ...(societyId ? { societyId } : {}) },
    _sum: { amount: true },
    _count: { _all: true },
  });
  const pick = (type) => {
    const row = rows.find((r) => r.type === type);
    return {
      total: new Prisma.Decimal(row?._sum.amount || 0),
      count: row ? row._count._all : 0,
    };
  };
  return { income: pick("INCOME"), expense: pick("EXPENSE") };
}

/**
 * @route   GET /api/dashboard
 * @desc    Get overall dashboard stats (Admin only)
 * @access  Admin only
 */
router.get("/", adminOnly, async (req, res, next) => {
  try {
    const [
      budgetSum,
      societyCount,
      stats,
      recentTransactions,
      eventCount,
      upcomingEvents,
      projectGroups,
    ] = await Promise.all([
      prisma.society.aggregate({ _sum: { budget: true } }),
      prisma.society.count(),
      // AUD-005: only APPROVED transactions count
      approvedStats(),
      prisma.transaction.findMany({
        include: { society: SOCIETY_SELECT },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: 5,
      }),
      prisma.event.count(),
      prisma.calendarEvent.findMany({
        where: upcomingWhere(),
        include: { society: SOCIETY_SELECT },
        orderBy: [{ date: "asc" }, { id: "asc" }],
        take: 5,
      }),
      prisma.project.groupBy({ by: ["status"], _count: { _all: true } }),
    ]);

    const budget = new Prisma.Decimal(budgetSum._sum.budget || 0);
    const totalIncome = stats.income.total;
    const totalExpense = stats.expense.total;

    res.json({
      success: true,
      data: {
        summary: {
          totalBudget: budget.toNumber(),
          totalBalance: balanceFrom(budget, totalIncome, totalExpense),
          totalIncome: totalIncome.toNumber(),
          totalExpense: totalExpense.toNumber(),
          transactionCount: stats.income.count + stats.expense.count,
          societyCount,
          eventCount,
        },
        projectStats: projectGroups.map((g) => ({
          _id: g.status,
          count: g._count._all,
        })),
        recentTransactions: recentTransactions.map(transactionToApi),
        upcomingEvents: upcomingEvents.map(calendarToApi),
      },
    });
  } catch (error) {
    next(error);
  }
});

/**
 * @route   GET /api/dashboard/societies
 * @desc    Events held, reports pending, overdue tasks and budget used, per unit (?term=2026)
 * @access  All authenticated users
 */
router.get("/societies", async (req, res, next) => {
  try {
    const { rows, term, terms } = await societyOverview(req.user, req.query);
    res.json({ success: true, data: rows, meta: { term, terms } });
  } catch (error) {
    next(error);
  }
});

/**
 * @route   GET /api/dashboard/society/:societyId
 * @desc    Get dashboard stats for a specific society
 * @access  Admin or Own Office Bearer
 */
router.get("/society/:societyId", societyAccess, async (req, res, next) => {
  try {
    const { societyId } = req.params;
    if (!isValidId(societyId)) {
      return invalidId(res);
    }
    const id = societyId.toLowerCase();

    const society = await prisma.society.findUnique({
      where: { id },
      include: SOCIETY_INCLUDE,
    });
    if (!society) {
      return res.status(404).json({
        success: false,
        message: "Society not found",
      });
    }

    const [stats, recentTransactions, events, upcomingEvents, projects] =
      await Promise.all([
        approvedStats(id),
        prisma.transaction.findMany({
          where: { societyId: id },
          include: TRANSACTION_INCLUDE,
          orderBy: [{ createdAt: "desc" }, { id: "desc" }],
          take: 10,
        }),
        prisma.event.findMany({
          where: { societyId: id },
          include: EVENT_INCLUDE,
          orderBy: [{ date: "desc" }, { id: "desc" }],
          take: 5,
        }),
        prisma.calendarEvent.findMany({
          where: upcomingWhere({ societyId: id }),
          orderBy: [{ date: "asc" }, { id: "asc" }],
          take: 5,
        }),
        prisma.project.findMany({
          where: { societyId: id },
          include: PROJECT_INCLUDE,
          orderBy: [{ createdAt: "desc" }, { id: "desc" }],
          take: 5,
        }),
      ]);

    const totalIncome = stats.income.total;
    const totalExpense = stats.expense.total;
    const budget = toApi(society.budget);
    const balance = balanceFrom(society.budget, totalIncome, totalExpense);

    const canViewFinance =
      Boolean(req.user.isSuperAdmin) ||
      isGrantingLevel(
        (await resolvePermissions(req.user.id)).permissions["finance:view"],
      );

    const data = {
      society: { ...societyToApi(society), balance },
      summary: {
        budget,
        balance,
        totalIncome: totalIncome.toNumber(),
        totalExpense: totalExpense.toNumber(),
        memberCount: society.members.length,
        officeBearerCount: society.officeBearers.length,
      },
      recentTransactions: recentTransactions.map(transactionToApi),
      events: events.map(eventToApi),
      upcomingEvents: upcomingEvents.map((e) => toApi(e)),
      projects: projects.map(projectToApi),
    };

    if (!canViewFinance) {
      delete data.society.budget;
      delete data.society.balance;
      delete data.summary.budget;
      delete data.summary.balance;
      delete data.summary.totalIncome;
      delete data.summary.totalExpense;
      data.recentTransactions = [];
    }

    res.json({ success: true, data });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
