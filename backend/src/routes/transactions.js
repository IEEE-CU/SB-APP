const express = require("express");
const { prisma } = require("../config/prisma");
const { isValidId } = require("../db/ids");
const { lockTransaction } = require("../db/locks");
const {
  authenticate,
  adminOnly,
  societyAccess,
} = require("../middleware/auth");
const { requirePermission } = require("../middleware/rbac");
const { logAudit } = require("../services/auditLogger");
const {
  TRANSACTION_INCLUDE,
  transactionToApi,
  requireAmount,
} = require("../services/finance");
const { parseLimit } = require("../utils/pagination");

const router = express.Router();

// All routes require authentication
router.use(authenticate);

/*
 * AUD-005 finance workflow.
 *
 *  - Every route requires the matching RBAC permission (finance:view / create /
 *    edit / delete / approve) in addition to the society scope. Administrators are
 *    unrestricted by society scope, and an administrator who created a transaction
 *    may approve it (the one creator-versus-approver exception below); no role ever
 *    grants a permission by itself.
 *  - New transactions start PENDING; createdBy is the authenticated caller. A
 *    client cannot set createdBy, approvedBy or approvalStatus.
 *  - PENDING -> APPROVED or REJECTED, once, through PATCH /:id/approve|reject
 *    (finance:approve). The decision is a conditional update on status PENDING, so
 *    two concurrent decisions cannot both succeed. A creator cannot approve their
 *    own transaction unless they are an administrator (who still needs the
 *    permission).
 *  - Only PENDING transactions can be edited or deleted. An APPROVED transaction is
 *    never changed or removed: it is offset by a reversal (POST /:id/reverse), a
 *    separate PENDING transaction that goes through the same approval.
 *  - Balances and dashboards count APPROVED transactions only.
 *  - Every state change commits together with its audit row (one database
 *    transaction): a transaction can never be approved without the audit entry that
 *    says who approved it, and an audit entry never exists for a change that did not
 *    happen.
 */

const APPROVAL_STATUSES = ["PENDING", "APPROVED", "REJECTED"];
const TYPES = ["INCOME", "EXPENSE"];

const isAdmin = (user) => Boolean(user.isSuperAdmin);

// Administrators are unrestricted; everyone else only acts on their own society.
// Fails closed when either society is missing.
const inCallerScope = (user, societyId) => {
  if (isAdmin(user)) return true;
  const own = user.societyId ? String(user.societyId) : null;
  return Boolean(own) && own === (societyId ? String(societyId) : null);
};

const invalidId = (res) =>
  res.status(400).json({ success: false, message: "Invalid ID format." });

const outOfScope = (res) =>
  res
    .status(403)
    .json({ success: false, message: "Access restricted to your own society" });

const conflict = (res, message) =>
  res.status(409).json({ success: false, message });

const populated = async (id, db = prisma) => {
  const row = await db.transaction.findUnique({
    where: { id },
    include: TRANSACTION_INCLUDE,
  });
  return row && transactionToApi(row);
};

// For :id routes, after the permission check: 400 for a malformed id, 404 for an
// unknown one, 403 for another society's transaction. Returns the row, or null after
// having answered.
const loadInScope = async (req, res) => {
  if (!isValidId(req.params.id)) {
    invalidId(res);
    return null;
  }
  const transaction = await prisma.transaction.findUnique({
    where: { id: req.params.id },
  });
  if (!transaction) {
    res.status(404).json({ success: false, message: "Transaction not found" });
    return null;
  }
  if (!inCallerScope(req.user, transaction.societyId)) {
    outOfScope(res);
    return null;
  }
  return transaction;
};

// Written through the transaction client so the entry commits (or rolls back) with the change.
const audit = (req, action, transaction, extra = {}, tx) =>
  logAudit({
    tx,
    user: req.user.id,
    action,
    module: "finance",
    route: req.originalUrl,
    method: req.method,
    result: "allowed",
    reason: `${action} ${transaction.id}`,
    ipAddress: req.ip,
    metadata: {
      transactionId: transaction.id,
      societyId: transaction.societyId,
      ...extra,
    },
  });

// Shared list filter (type, category, dates, approvalStatus). Returns null after
// answering 400 for an invalid approvalStatus or date; `empty` is true when a filter
// value can match nothing at all.
const buildFilter = (req, res, base) => {
  const { type, category, startDate, endDate, approvalStatus } = req.query;
  const where = { ...base };
  const asText = (v) => (typeof v === "string" ? v : undefined);
  if (type !== undefined) {
    // An unknown type matches no transaction (not an error), as before.
    where.type = TYPES.includes(type) ? type : null;
    if (where.type === null) return { where, empty: true };
  }
  if (category) {
    const text = asText(category);
    if (text === undefined) return { where, empty: true };
    where.category = text;
  }
  if (approvalStatus) {
    if (!APPROVAL_STATUSES.includes(approvalStatus)) {
      res
        .status(400)
        .json({ success: false, message: "Invalid approval status" });
      return null;
    }
    where.approvalStatus = approvalStatus;
  }
  if (startDate || endDate) {
    where.date = {};
    for (const [key, value] of [
      ["gte", startDate],
      ["lte", endDate],
    ]) {
      if (!value) continue;
      const when = new Date(value);
      if (typeof value !== "string" || Number.isNaN(when.getTime())) {
        res.status(400).json({ success: false, message: "Invalid date." });
        return null;
      }
      where.date[key] = when;
    }
  }
  return { where, empty: false };
};

const listTransactions = async (req, res, next, base) => {
  try {
    const filter = buildFilter(req, res, base);
    if (!filter) return;
    if (filter.empty) return res.json({ success: true, count: 0, data: [] });

    const rows = await prisma.transaction.findMany({
      where: filter.where,
      include: TRANSACTION_INCLUDE,
      orderBy: [{ date: "desc" }, { id: "desc" }],
      take: parseLimit(req.query.limit === undefined ? 100 : req.query.limit),
    });

    return res.json({
      success: true,
      count: rows.length,
      data: rows.map(transactionToApi),
    });
  } catch (error) {
    return next(error);
  }
};

/**
 * @route   GET /api/transactions
 * @desc    Get all transactions, every status (Admin only)
 * @access  finance:view AND administrator.
 */
router.get(
  "/",
  requirePermission("finance", "view"),
  adminOnly,
  (req, res, next) => listTransactions(req, res, next, {}),
);

/**
 * @route   GET /api/transactions/society/:societyId
 * @desc    Get transactions for a specific society, every status
 * @access  finance:view AND (Admin or Own Society).
 */
router.get(
  "/society/:societyId",
  societyAccess,
  requirePermission("finance", "view"),
  (req, res, next) => {
    if (!isValidId(req.params.societyId)) return invalidId(res);
    return listTransactions(req, res, next, {
      societyId: req.params.societyId,
    });
  },
);

/**
 * @route   GET /api/transactions/:id
 * @desc    Get transaction by ID
 * @access  finance:view AND (Admin or Own Society).
 */
router.get(
  "/:id",
  requirePermission("finance", "view"),
  async (req, res, next) => {
    try {
      if (!isValidId(req.params.id)) return invalidId(res);

      const row = await prisma.transaction.findUnique({
        where: { id: req.params.id },
        include: TRANSACTION_INCLUDE,
      });

      if (!row) {
        return res.status(404).json({
          success: false,
          message: "Transaction not found",
        });
      }

      if (!inCallerScope(req.user, row.societyId)) return outOfScope(res);

      return res.json({
        success: true,
        data: transactionToApi(row),
      });
    } catch (error) {
      return next(error);
    }
  },
);

/**
 * @route   POST /api/transactions
 * @desc    Create new transaction (starts PENDING)
 * @access  finance:create AND (Admin or Own Society)
 */
router.post(
  "/",
  societyAccess,
  requirePermission("finance", "create"),
  async (req, res, next) => {
    try {
      const { societyId, type, amount, category, description, date } = req.body;

      // For non-admins societyAccess has already filled in their own society.
      const targetSocietyId = societyId || req.user.societyId;

      if (!targetSocietyId) {
        return res.status(400).json({
          success: false,
          message: "Society ID is required",
        });
      }

      // The society must be a well-formed id and exist (a non-admin has already been
      // limited to their own by societyAccess). Arrays, objects and numbers are rejected.
      if (typeof targetSocietyId !== "string" || !isValidId(targetSocietyId))
        return invalidId(res);
      const society = await prisma.society.findUnique({
        where: { id: targetSocietyId },
        select: { id: true },
      });
      if (!society) {
        return res
          .status(404)
          .json({ success: false, message: "Society not found." });
      }

      const parsedAmount = requireAmount(amount);

      // approvalStatus, createdBy and approvedBy are server-controlled: whatever
      // the body says is ignored. The row and its audit entry commit together.
      const created = await prisma.$transaction(async (tx) => {
        const row = await tx.transaction.create({
          data: {
            societyId: society.id,
            type,
            amount: parsedAmount,
            category,
            description,
            date: date ? new Date(date) : new Date(),
            approvalStatus: "PENDING",
            createdById: req.user.id,
          },
        });
        await audit(req, "finance_transaction_created", row, {}, tx);
        return row;
      });

      return res.status(201).json({
        success: true,
        data: await populated(created.id),
      });
    } catch (error) {
      return next(error);
    }
  },
);

/**
 * @route   PUT /api/transactions/:id
 * @desc    Update a PENDING transaction
 * @access  finance:edit AND (Admin or Own Society)
 */
router.put(
  "/:id",
  requirePermission("finance", "edit"),
  async (req, res, next) => {
    try {
      const transaction = await loadInScope(req, res);
      if (!transaction) return undefined;

      if (transaction.reversalOfId) {
        return conflict(
          res,
          "A reversal cannot be edited; reject or delete it and create another",
        );
      }
      if (transaction.approvalStatus === "APPROVED") {
        return conflict(
          res,
          "Approved transactions cannot be edited; create a reversal instead",
        );
      }
      if (transaction.approvalStatus !== "PENDING") {
        return conflict(res, "Only pending transactions can be edited");
      }

      // Update allowed fields
      const { type, amount, category, description, date } = req.body;
      const updates = {};
      if (type) updates.type = type;
      if (amount !== undefined) updates.amount = requireAmount(amount);
      if (category) updates.category = category;
      if (description !== undefined) updates.description = description;
      if (date) updates.date = new Date(date);

      // Conditional on still being PENDING, so a concurrent approval wins cleanly.
      // The change and its audit entry are one database transaction.
      const edited = await prisma.$transaction(async (tx) => {
        const result = await tx.transaction.updateMany({
          where: { id: transaction.id, approvalStatus: "PENDING" },
          data: updates,
        });
        if (result.count === 0) return false;
        await audit(
          req,
          "finance_transaction_edited",
          transaction,
          { changedFields: Object.keys(updates) },
          tx,
        );
        return true;
      });
      if (!edited)
        return conflict(
          res,
          "The transaction was decided while it was being edited",
        );

      return res.json({
        success: true,
        data: await populated(transaction.id),
      });
    } catch (error) {
      return next(error);
    }
  },
);

/**
 * @route   DELETE /api/transactions/:id
 * @desc    Delete a PENDING transaction (approved and rejected ones are kept)
 * @access  finance:delete AND (Admin or Own Society)
 */
router.delete(
  "/:id",
  requirePermission("finance", "delete"),
  async (req, res, next) => {
    try {
      const transaction = await loadInScope(req, res);
      if (!transaction) return undefined;

      if (transaction.approvalStatus === "APPROVED") {
        return conflict(
          res,
          "Approved transactions cannot be deleted; create a reversal instead",
        );
      }
      if (transaction.approvalStatus !== "PENDING") {
        return conflict(
          res,
          "Only pending transactions can be deleted; rejected ones are kept for the record",
        );
      }

      // The delete and its audit entry are one database transaction, so a deleted row
      // always leaves durable evidence of who removed it.
      const deleted = await prisma.$transaction(async (tx) => {
        // Lock and reload: a concurrent edit may have changed the row since loadInScope,
        // and the audit entry must describe what is actually removed.
        await lockTransaction(tx, transaction.id);
        const current = await tx.transaction.findUnique({
          where: { id: transaction.id },
        });
        if (!current || current.approvalStatus !== "PENDING") return false;
        await tx.transaction.delete({ where: { id: current.id } });
        await audit(
          req,
          "finance_transaction_deleted",
          current,
          {
            type: current.type,
            amount: String(current.amount),
            category: current.category,
          },
          tx,
        );
        return true;
      });
      if (!deleted)
        return conflict(
          res,
          "The transaction was decided while it was being deleted",
        );

      return res.json({
        success: true,
        message: "Transaction deleted",
      });
    } catch (error) {
      return next(error);
    }
  },
);

// Approve or reject a PENDING transaction.
const decide = (decision) => async (req, res, next) => {
  try {
    const transaction = await loadInScope(req, res);
    if (!transaction) return undefined;

    if (transaction.approvalStatus !== "PENDING") {
      return conflict(
        res,
        `Transaction is already ${transaction.approvalStatus.toLowerCase()}`,
      );
    }

    // A creator may not approve their own transaction; an administrator (who
    // still needed finance:approve to get here) may. Legacy records without a
    // createdBy have no known creator to compare against.
    if (
      decision === "APPROVED" &&
      !isAdmin(req.user) &&
      transaction.createdById &&
      transaction.createdById === req.user.id
    ) {
      return res.status(403).json({
        success: false,
        message: "You cannot approve a transaction you created",
      });
    }

    const action =
      decision === "APPROVED"
        ? "finance_transaction_approved"
        : "finance_transaction_rejected";

    // The decision, the check that a reversal's original is still approved, and the audit
    // entry are ONE database transaction. The update is conditional on status PENDING, so
    // only one concurrent decision can win; the loser changes nothing and audits nothing.
    const outcome = await prisma.$transaction(async (tx) => {
      // A reversal only makes sense while the transaction it offsets is approved.
      if (decision === "APPROVED" && transaction.reversalOfId) {
        const original = await tx.transaction.findFirst({
          where: {
            id: transaction.reversalOfId,
            societyId: transaction.societyId,
            approvalStatus: "APPROVED",
          },
          select: { id: true },
        });
        if (!original) return { error: "original-not-approved" };
      }

      const decided = {
        approvalStatus: decision,
        decidedById: req.user.id,
        decidedAt: new Date(),
      };
      if (decision === "APPROVED") decided.approvedById = req.user.id;

      const result = await tx.transaction.updateMany({
        where: { id: transaction.id, approvalStatus: "PENDING" },
        data: decided,
      });
      if (result.count === 0) return { error: "already-decided" };

      const row = await tx.transaction.findUnique({
        where: { id: transaction.id },
      });
      await audit(req, action, row, {}, tx);
      return { row };
    });

    if (outcome.error === "original-not-approved")
      return conflict(
        res,
        "The transaction being reversed is no longer approved",
      );
    if (outcome.error === "already-decided")
      return conflict(res, "Transaction was already decided");

    return res.json({
      success: true,
      data: await populated(outcome.row.id),
    });
  } catch (error) {
    return next(error);
  }
};

/**
 * @route   PATCH /api/transactions/:id/approve
 * @desc    Approve a PENDING transaction
 * @access  finance:approve AND (Admin or Own Society)
 */
router.patch(
  "/:id/approve",
  requirePermission("finance", "approve"),
  decide("APPROVED"),
);

/**
 * @route   PATCH /api/transactions/:id/reject
 * @desc    Reject a PENDING transaction
 * @access  finance:approve AND (Admin or Own Society)
 */
router.patch(
  "/:id/reject",
  requirePermission("finance", "approve"),
  decide("REJECTED"),
);

/**
 * @route   POST /api/transactions/:id/reverse
 * @desc    Offset an APPROVED transaction with a PENDING reversal (opposite type, same
 *          amount, linked through reversalOf). The original is never modified.
 * @access  finance:edit AND (Admin or Own Society)
 */
router.post(
  "/:id/reverse",
  requirePermission("finance", "edit"),
  async (req, res, next) => {
    try {
      const original = await loadInScope(req, res);
      if (!original) return undefined;

      const { reason } = req.body || {};
      if (
        reason !== undefined &&
        (typeof reason !== "string" || reason.length > 500)
      ) {
        return res.status(400).json({
          success: false,
          message: "reason must be a string of at most 500 characters",
        });
      }

      if (original.reversalOfId)
        return conflict(res, "A reversal cannot itself be reversed");
      if (original.approvalStatus !== "APPROVED") {
        return conflict(res, "Only approved transactions can be reversed");
      }

      const alreadyReversed =
        "This transaction already has a pending or approved reversal";
      const existing = await prisma.transaction.findFirst({
        where: {
          reversalOfId: original.id,
          approvalStatus: { in: ["PENDING", "APPROVED"] },
        },
        select: { id: true },
      });
      if (existing) return conflict(res, alreadyReversed);

      let reversal;
      try {
        // The reversal and its audit entry commit together.
        reversal = await prisma.$transaction(async (tx) => {
          const row = await tx.transaction.create({
            data: {
              societyId: original.societyId,
              type: original.type === "INCOME" ? "EXPENSE" : "INCOME",
              amount: original.amount,
              category: original.category,
              description: `Reversal of transaction ${original.id}`,
              date: new Date(),
              notes: reason,
              approvalStatus: "PENDING",
              createdById: req.user.id,
              reversalOfId: original.id,
            },
          });
          await audit(
            req,
            "finance_transaction_reversal_created",
            row,
            { reversalOf: original.id },
            tx,
          );
          return row;
        });
      } catch (error) {
        // The partial unique indexes make a concurrent duplicate fail here.
        if (error && error.code === "P2002")
          return conflict(res, alreadyReversed);
        throw error;
      }

      return res.status(201).json({
        success: true,
        data: await populated(reversal.id),
      });
    } catch (error) {
      return next(error);
    }
  },
);

module.exports = router;
