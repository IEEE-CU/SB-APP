"use strict";

const { prisma } = require("../config/prisma");
const { isValidId } = require("../db/ids");
const { lockTransaction } = require("../db/locks");
const { logAudit } = require("./auditLogger");
const { notify, withFinanceAccess } = require("./notifications");
const {
  TRANSACTION_INCLUDE,
  transactionToApi,
  requireAmount,
} = require("./finance");
const { ServiceError } = require("./serviceError");
const { parseLimit } = require("../utils/pagination");

/*
 * Finance workflow rules (AUD-005). The route only reads the request and shapes
 * the answer; everything below decides and writes. Every function takes `ctx`:
 *   { user, ip, route, method }  (the caller and what the audit row records).
 *
 *  - New transactions start PENDING; createdBy is the caller. A client cannot set
 *    createdBy, approvedBy or approvalStatus.
 *  - PENDING -> APPROVED or REJECTED, once. The decision is a conditional update on
 *    status PENDING, so two concurrent decisions cannot both succeed. A creator
 *    cannot approve their own transaction unless they are an administrator.
 *  - Only PENDING transactions can be edited or deleted. An APPROVED one is offset
 *    by a reversal (a separate PENDING transaction that goes through approval).
 *  - Every state change commits together with its audit row (one database
 *    transaction).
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

const invalidId = () => new ServiceError(400, "Invalid ID format.");
const outOfScope = () =>
  new ServiceError(403, "Access restricted to your own society");
const conflict = (message) => new ServiceError(409, message);

const populated = async (id) => {
  const row = await prisma.transaction.findUnique({
    where: { id },
    include: TRANSACTION_INCLUDE,
  });
  return row && transactionToApi(row);
};

// 400 for a malformed id, 404 for an unknown one, 403 for another society's.
const loadInScope = async (ctx, id) => {
  if (!isValidId(id)) throw invalidId();
  const transaction = await prisma.transaction.findUnique({ where: { id } });
  if (!transaction) throw new ServiceError(404, "Transaction not found");
  if (!inCallerScope(ctx.user, transaction.societyId)) throw outOfScope();
  return transaction;
};

// Written through the transaction client so the entry commits (or rolls back)
// with the change.
const audit = (ctx, action, transaction, extra, tx) =>
  logAudit({
    tx,
    user: ctx.user.id,
    action,
    module: "finance",
    route: ctx.route,
    method: ctx.method,
    result: "allowed",
    reason: `${action} ${transaction.id}`,
    ipAddress: ctx.ip,
    metadata: {
      transactionId: transaction.id,
      societyId: transaction.societyId,
      ...extra,
    },
  });

// Shared list filter (type, category, dates, approvalStatus). `empty` is true when
// a filter value can match nothing at all; an invalid status or date is a 400.
const buildFilter = (query, base) => {
  const { type, category, startDate, endDate, approvalStatus } = query;
  const where = { ...base };
  if (type !== undefined) {
    // An unknown type matches no transaction (not an error), as before.
    where.type = TYPES.includes(type) ? type : null;
    if (where.type === null) return { where, empty: true };
  }
  if (category) {
    if (typeof category !== "string") return { where, empty: true };
    where.category = category;
  }
  if (approvalStatus) {
    if (!APPROVAL_STATUSES.includes(approvalStatus)) {
      throw new ServiceError(400, "Invalid approval status");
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
        throw new ServiceError(400, "Invalid date.");
      }
      where.date[key] = when;
    }
  }
  return { where, empty: false };
};

const list = async (query, base) => {
  const filter = buildFilter(query, base);
  if (filter.empty) return [];
  // ?order=id with ?after=<last id> walks the whole list without skipping entries
  const byId = query.order === "id";
  const after = byId && typeof query.after === "string" ? query.after : "";
  if (after && !isValidId(after)) throw invalidId();
  const rows = await prisma.transaction.findMany({
    where: after ? { ...filter.where, id: { gt: after } } : filter.where,
    include: TRANSACTION_INCLUDE,
    orderBy: byId ? [{ id: "asc" }] : [{ date: "desc" }, { id: "desc" }],
    take: parseLimit(query.limit === undefined ? 100 : query.limit),
  });
  return rows.map(transactionToApi);
};

const listAll = (query) => list(query, {});

const listForSociety = (societyId, query) => {
  if (!isValidId(societyId)) throw invalidId();
  return list(query, { societyId });
};

const getTransaction = async (ctx, id) => {
  if (!isValidId(id)) throw invalidId();
  const row = await prisma.transaction.findUnique({
    where: { id },
    include: TRANSACTION_INCLUDE,
  });
  if (!row) throw new ServiceError(404, "Transaction not found");
  if (!inCallerScope(ctx.user, row.societyId)) throw outOfScope();
  return transactionToApi(row);
};

const createTransaction = async (ctx, body) => {
  const { societyId, type, amount, category, description, date } = body;

  // For non-admins societyAccess has already filled in their own society.
  const targetSocietyId = societyId || ctx.user.societyId;
  if (!targetSocietyId) throw new ServiceError(400, "Society ID is required");

  // Well-formed and existing (a non-admin was already limited to their own by
  // societyAccess). Arrays, objects and numbers are rejected.
  if (typeof targetSocietyId !== "string" || !isValidId(targetSocietyId))
    throw invalidId();
  const society = await prisma.society.findUnique({
    where: { id: targetSocietyId },
    select: { id: true },
  });
  if (!society) throw new ServiceError(404, "Society not found.");

  const parsedAmount = requireAmount(amount);

  // approvalStatus, createdBy and approvedBy are server-controlled: whatever the
  // body says is ignored. The row and its audit entry commit together.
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
        createdById: ctx.user.id,
      },
    });
    await audit(ctx, "finance_transaction_created", row, {}, tx);
    return row;
  });
  return populated(created.id);
};

const updateTransaction = async (ctx, id, body) => {
  const transaction = await loadInScope(ctx, id);

  if (transaction.reversalOfId) {
    throw conflict(
      "A reversal cannot be edited; reject or delete it and create another",
    );
  }
  if (transaction.approvalStatus === "APPROVED") {
    throw conflict(
      "Approved transactions cannot be edited; create a reversal instead",
    );
  }
  if (transaction.approvalStatus !== "PENDING") {
    throw conflict("Only pending transactions can be edited");
  }

  const { type, amount, category, description, date } = body;
  const updates = {};
  if (type) updates.type = type;
  if (amount !== undefined) updates.amount = requireAmount(amount);
  if (category) updates.category = category;
  if (description !== undefined) updates.description = description;
  if (date) updates.date = new Date(date);

  // Conditional on still being PENDING, so a concurrent approval wins cleanly.
  const edited = await prisma.$transaction(async (tx) => {
    const result = await tx.transaction.updateMany({
      where: { id: transaction.id, approvalStatus: "PENDING" },
      data: { ...updates, editedByIds: { push: ctx.user.id } },
    });
    if (result.count === 0) return false;
    await audit(
      ctx,
      "finance_transaction_edited",
      transaction,
      { changedFields: Object.keys(updates) },
      tx,
    );
    return true;
  });
  if (!edited)
    throw conflict("The transaction was decided while it was being edited");

  return populated(transaction.id);
};

const deleteTransaction = async (ctx, id) => {
  const transaction = await loadInScope(ctx, id);

  if (transaction.approvalStatus === "APPROVED") {
    throw conflict(
      "Approved transactions cannot be deleted; create a reversal instead",
    );
  }
  if (transaction.approvalStatus !== "PENDING") {
    throw conflict(
      "Only pending transactions can be deleted; rejected ones are kept for the record",
    );
  }

  // The delete and its audit entry are one database transaction, so a deleted row
  // always leaves durable evidence of who removed it.
  const deleted = await prisma.$transaction(async (tx) => {
    // Lock and reload: a concurrent edit may have changed the row since
    // loadInScope, and the audit entry must describe what is actually removed.
    await lockTransaction(tx, transaction.id);
    const current = await tx.transaction.findUnique({
      where: { id: transaction.id },
    });
    if (!current || current.approvalStatus !== "PENDING") return false;
    await tx.transaction.delete({ where: { id: current.id } });
    await audit(
      ctx,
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
    throw conflict("The transaction was decided while it was being deleted");
};

// Approve or reject a PENDING transaction.
const decideTransaction = async (ctx, id, decision, body) => {
  const transaction = await loadInScope(ctx, id);

  if (transaction.approvalStatus !== "PENDING") {
    throw conflict(
      `Transaction is already ${transaction.approvalStatus.toLowerCase()}`,
    );
  }

  // A creator may not approve their own transaction; an administrator (who still
  // needed finance:approve to get here) may. Legacy records without a createdBy
  // have no known creator to compare against.
  if (
    decision === "APPROVED" &&
    !isAdmin(ctx.user) &&
    transaction.createdById &&
    transaction.createdById === ctx.user.id
  ) {
    throw new ServiceError(403, "You cannot approve a transaction you created");
  }

  // Changing an entry and then approving it is the same as approving your own.
  const ownEdit = decision === "APPROVED" && !isAdmin(ctx.user);
  if (ownEdit && transaction.editedByIds?.includes(ctx.user.id)) {
    throw new ServiceError(403, "You cannot approve a transaction you edited");
  }

  // The version the caller read, so a decision cannot land on an entry that has
  // changed since. Required to approve.
  const seen = body?.updatedAt;
  if (seen === undefined && decision === "APPROVED") {
    throw new ServiceError(400, "updatedAt of the entry you read is required");
  }
  if (seen !== undefined) {
    if (typeof seen !== "string" || Number.isNaN(Date.parse(seen)))
      throw new ServiceError(400, "Invalid date.");
    if (Date.parse(seen) !== transaction.updatedAt.getTime()) {
      throw conflict(
        "The transaction changed after you opened it; check it again",
      );
    }
  }

  const action =
    decision === "APPROVED"
      ? "finance_transaction_approved"
      : "finance_transaction_rejected";

  // The decision, the check that a reversal's original is still approved, and the
  // audit entry are ONE database transaction. The update is conditional on status
  // PENDING, so only one concurrent decision can win; the loser changes nothing
  // and audits nothing.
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
      decidedById: ctx.user.id,
      decidedAt: new Date(),
    };
    if (decision === "APPROVED") decided.approvedById = ctx.user.id;

    const result = await tx.transaction.updateMany({
      // the same checks again, so an edit arriving in between cannot slip past
      where: {
        id: transaction.id,
        approvalStatus: "PENDING",
        updatedAt: transaction.updatedAt,
      },
      data: decided,
    });
    if (result.count === 0) return { error: "already-decided" };

    const row = await tx.transaction.findUnique({
      where: { id: transaction.id },
    });
    await audit(ctx, action, row, {}, tx);
    const notifications = await notify(tx, {
      // Only while they may still read this society's finance.
      recipients: await withFinanceAccess(
        tx,
        [row.createdById].filter(Boolean),
        row.societyId,
      ),
      actorId: ctx.user.id,
      type: "finance",
      title: `Transaction ${decision.toLowerCase()}`,
      // No details: this stored copy would outlive the access to them.
      message: `${ctx.user.name} ${decision.toLowerCase()} your transaction`,
      link: "/finance",
      societyId: row.societyId,
    });
    return { row, notifications };
  });

  if (outcome.error === "original-not-approved")
    throw conflict("The transaction being reversed is no longer approved");
  if (outcome.error === "already-decided")
    throw conflict("Transaction was already decided");

  ctx.deliver?.(outcome.notifications);
  return populated(outcome.row.id);
};

// Offset an APPROVED transaction with a PENDING reversal (opposite type, same
// amount, linked through reversalOf). The original is never modified.
const reverseTransaction = async (ctx, id, body) => {
  const original = await loadInScope(ctx, id);

  const { reason } = body || {};
  if (
    reason !== undefined &&
    (typeof reason !== "string" || reason.length > 500)
  ) {
    throw new ServiceError(
      400,
      "reason must be a string of at most 500 characters",
    );
  }

  if (original.reversalOfId)
    throw conflict("A reversal cannot itself be reversed");
  if (original.approvalStatus !== "APPROVED") {
    throw conflict("Only approved transactions can be reversed");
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
  if (existing) throw conflict(alreadyReversed);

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
          createdById: ctx.user.id,
          reversalOfId: original.id,
        },
      });
      await audit(
        ctx,
        "finance_transaction_reversal_created",
        row,
        { reversalOf: original.id },
        tx,
      );
      return row;
    });
  } catch (error) {
    // The partial unique indexes make a concurrent duplicate fail here.
    if (error && error.code === "P2002") throw conflict(alreadyReversed);
    throw error;
  }

  return populated(reversal.id);
};

module.exports = {
  listAll,
  listForSociety,
  getTransaction,
  createTransaction,
  updateTransaction,
  deleteTransaction,
  decideTransaction,
  reverseTransaction,
};
