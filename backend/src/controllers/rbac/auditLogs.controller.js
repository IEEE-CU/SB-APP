const { prisma } = require("../../config/prisma");
const { isValidId } = require("../../db/ids");
const { logDenied } = require("../../services/auditLogger");

/**
 * Flat API entry from a stored row. The logger saves the actor as userId and
 * route/method/result/reason/metadata under details; rows written before that
 * (userId null, no details) map to nulls and an empty metadata object.
 */
function toEntry(row) {
  const actor = row.user || null;
  const details = row.details || {};
  return {
    id: row.id,
    user: actor ? { id: actor.id, name: actor.name, email: actor.email } : null,
    action: row.action,
    module: row.module,
    route: details.route ?? null,
    method: details.method ?? null,
    result: details.result ?? null,
    reason: details.reason ?? null,
    metadata: details.metadata ?? {},
    timestamp: row.createdAt,
  };
}

/**
 * GET /api/audit-logs
 * Returns a paginated, filterable audit trail.
 */
const getAuditLogs = async (req, res, next) => {
  try {
    // The audit trail spans every society, so only the super admin may read it.
    const isAuthorized = Boolean(req.user.isSuperAdmin);

    if (!isAuthorized) {
      await logDenied(req, "roles_access", "Audit logs are super admin only");
      return res.status(403).json({
        success: false,
        error: {
          code: "PERMISSION_DENIED",
          message: "Only Super Admin (SB Branch Counselor) can view audit logs",
        },
      });
    }

    const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
    const limit = Math.min(
      Math.max(parseInt(req.query.limit, 10) || 20, 1),
      100,
    );
    const skip = (page - 1) * limit;

    const invalid = (message) =>
      res.status(400).json({
        success: false,
        error: { code: "VALIDATION_ERROR", message },
      });

    // Filters are applied to the fields the AuditLog schema actually stores:
    // actor -> userId, result -> details.result, timestamp -> createdAt.
    // Each must be a plain string so a query-string object can never reach the query
    // (for example ?module[not]=x).
    const filter = {};

    const { user, module: moduleName, result, dateFrom, dateTo } = req.query;
    for (const [name, value] of Object.entries({
      user,
      module: moduleName,
      result,
      dateFrom,
      dateTo,
    })) {
      if (value !== undefined && typeof value !== "string") {
        return invalid(`${name} must be a single value`);
      }
    }

    if (user) {
      if (!isValidId(user)) return invalid("user must be a valid user id");
      filter.userId = user;
    }
    if (moduleName) {
      filter.module = moduleName;
    }
    if (result) {
      filter.details = { path: ["result"], equals: result };
    }

    if (dateFrom || dateTo) {
      filter.createdAt = {};
      if (dateFrom) {
        const from = new Date(dateFrom);
        if (Number.isNaN(from.getTime()))
          return invalid("dateFrom is not a valid date");
        filter.createdAt.gte = from;
      }
      if (dateTo) {
        const endOfDay = new Date(dateTo);
        if (Number.isNaN(endOfDay.getTime()))
          return invalid("dateTo is not a valid date");
        // a bare day covers all of it; a full timestamp is the boundary itself
        if (/^\d{4}-\d{2}-\d{2}$/.test(dateTo)) {
          endOfDay.setHours(23, 59, 59, 999);
        }
        filter.createdAt.lte = endOfDay;
      }
    }

    // Only name and email of the actor are populated; nothing else of the user
    // document (and never its credentials) reaches the response.
    const [rows, total] = await Promise.all([
      prisma.auditLog.findMany({
        where: filter,
        include: { user: { select: { id: true, name: true, email: true } } },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        skip,
        take: limit,
      }),
      prisma.auditLog.count({ where: filter }),
    ]);

    return res.status(200).json({
      success: true,
      data: rows.map(toEntry),
      meta: {
        page,
        limit,
        totalItems: total,
        totalPages: Math.ceil(total / limit),
      },
    });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  getAuditLogs,
};
