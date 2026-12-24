const express = require("express");
const {
  authenticate,
  adminOnly,
  societyAccess,
} = require("../middleware/auth");
const { requirePermission } = require("../middleware/rbac");
const transactions = require("../services/transactions");
const { respondOrNext } = require("../services/serviceError");
const { deliver } = require("../services/notifications");

const router = express.Router();

// All routes require authentication
router.use(authenticate);

// HTTP only: read the request, call the service, shape the answer. The finance
// rules (PENDING -> APPROVED/REJECTED once, reversals, society scope, audit in the
// same database transaction) live in services/transactions.js. Every route also
// needs the matching RBAC permission (finance:view/create/edit/delete/approve).

// What the audit row records about the request, and how saved notifications are pushed.
const ctxOf = (req) => ({
  user: req.user,
  ip: req.ip,
  route: req.originalUrl,
  method: req.method,
  deliver: (rows) => deliver(req.app.get("io"), rows),
});

const listAnswer = (res, data) =>
  res.json({ success: true, count: data.length, data });

/**
 * @route   GET /api/transactions
 * @desc    Get all transactions, every status (Admin only)
 * @access  finance:view AND administrator.
 */
router.get(
  "/",
  requirePermission("finance", "view"),
  adminOnly,
  async (req, res, next) => {
    try {
      return listAnswer(res, await transactions.listAll(req.query));
    } catch (error) {
      return respondOrNext(res, next, error);
    }
  },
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
  async (req, res, next) => {
    try {
      return listAnswer(
        res,
        await transactions.listForSociety(req.params.societyId, req.query),
      );
    } catch (error) {
      return respondOrNext(res, next, error);
    }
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
      const data = await transactions.getTransaction(ctxOf(req), req.params.id);
      return res.json({ success: true, data });
    } catch (error) {
      return respondOrNext(res, next, error);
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
      const data = await transactions.createTransaction(ctxOf(req), req.body);
      return res.status(201).json({ success: true, data });
    } catch (error) {
      return respondOrNext(res, next, error);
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
      const data = await transactions.updateTransaction(
        ctxOf(req),
        req.params.id,
        req.body,
      );
      return res.json({ success: true, data });
    } catch (error) {
      return respondOrNext(res, next, error);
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
      await transactions.deleteTransaction(ctxOf(req), req.params.id);
      return res.json({ success: true, message: "Transaction deleted" });
    } catch (error) {
      return respondOrNext(res, next, error);
    }
  },
);

const decide = (decision) => async (req, res, next) => {
  try {
    const data = await transactions.decideTransaction(
      ctxOf(req),
      req.params.id,
      decision,
      req.body,
    );
    return res.json({ success: true, data });
  } catch (error) {
    return respondOrNext(res, next, error);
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
 * @desc    Offset an APPROVED transaction with a PENDING reversal
 * @access  finance:edit AND (Admin or Own Society)
 */
router.post(
  "/:id/reverse",
  requirePermission("finance", "edit"),
  async (req, res, next) => {
    try {
      const data = await transactions.reverseTransaction(
        ctxOf(req),
        req.params.id,
        req.body,
      );
      return res.status(201).json({ success: true, data });
    } catch (error) {
      return respondOrNext(res, next, error);
    }
  },
);

module.exports = router;
