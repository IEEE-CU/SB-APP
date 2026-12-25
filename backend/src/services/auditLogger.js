const { prisma } = require("../config/prisma");
const { isValidId } = require("../db/ids");

/**
 * Utility function to create an audit log entry.
 * Can be imported and called anywhere in the application.
 *
 * Persistence: the audit_logs table stores the actor as `userId` and free-form
 * context in the `details` jsonb column. `user` is saved as `userId`; route,
 * method, result, reason and metadata are saved under `details`.
 *
 * Atomicity: pass the transaction client as `tx` when the audited action is
 * itself part of a database transaction. The row is then written in that same
 * transaction (it commits or rolls back with the action) and a failure to write
 * it is NOT swallowed - it aborts the action, so a state change can never
 * commit without its audit row. Without `tx` (access checks, denials) the
 * write is best-effort and a failure is only logged.
 *
 * `user` must be the authenticated actor. Describe anyone the action was
 * performed on in `metadata` (for example `metadata.targetUserId`).
 *
 * @param {Object} params - Audit log parameters
 * @param {string} params.user - User ID
 * @param {string} params.action - Action performed (e.g., "access_check", "role_assigned")
 * @param {string} params.module - Target module (e.g., "finance", "roles_access")
 * @param {string} params.route - The API endpoint route
 * @param {string} params.method - The HTTP method
 * @param {string} params.result - "allowed" or "denied"
 * @param {string} [params.reason] - Explanation for result
 * @param {string} [params.ipAddress] - IP address of request
 * @param {Object} [params.metadata] - Extra metadata context
 * @param {Object} [params.tx] - Prisma transaction client to write the row through
 */
async function logAudit({
  user,
  action,
  module,
  route,
  method,
  result,
  reason,
  ipAddress,
  metadata = {},
  tx,
}) {
  try {
    const actorIsId = Boolean(user) && isValidId(user);
    const details = { route, method, result, reason, metadata };
    // The actor is always kept as text too: userId is set to null when the user is deleted,
    // and the trail must still say who acted.
    if (user) details.actor = String(user).slice(0, 100);

    const auditEntry = await (tx || prisma).auditLog.create({
      data: {
        userId: actorIsId ? user : null,
        action,
        module,
        details,
        ipAddress: ipAddress || "",
      },
    });

    // Log to console for development visibility
    const statusColor =
      result === "allowed" ? "\x1b[32mAllowed\x1b[0m" : "\x1b[31mDenied\x1b[0m";
    console.log(
      `[AUDIT] ${statusColor} | User: ${user || "Guest"} | Action: ${action} | Module: ${module} | Route: ${method} ${route} | Reason: ${reason || "N/A"}`,
    );

    return auditEntry;
  } catch (error) {
    // Inside a transaction a lost audit row must abort the action.
    if (tx) throw error;
    console.error("Failed to write audit log:", error);
  }
}

/** A refusal made by a handler itself, after or instead of requirePermission. */
const logDenied = (req, module, reason) =>
  logAudit({
    user: req.user.id,
    action: "access_check",
    module,
    route: req.originalUrl,
    method: req.method,
    result: "denied",
    reason,
    ipAddress: req.ip,
  });

module.exports = {
  logAudit,
  logDenied,
};
