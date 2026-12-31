const express = require("express");
const { prisma } = require("../config/prisma");
const { isValidId } = require("../db/ids");
const { toInt } = require("../db/coerce");
const { parseMoney } = require("../db/money");
const { ValidationError } = require("../db/validation");
const { authenticate, societyAccess } = require("../middleware/auth");
const { requirePermission } = require("../middleware/rbac");
const {
  invalidId,
  notFound,
  outOfOwnSociety,
  ownsSociety,
  pagination,
  pageMeta,
} = require("../utils/http");
const { REPORT_INCLUDE, reportToApi } = require("../services/projectReports");
const {
  notify,
  deliver,
  quoted,
  approversOf,
} = require("../services/notifications");
const { cleanRichText } = require("../utils/richText");

const router = express.Router();

// All routes require authentication
router.use(authenticate);

/**
 * Object-level scope check for a loaded report. A report belongs to the
 * society in `report.societyId`; `societyAccess` cannot enforce this on
 * `/:id` routes because they carry no society parameter. Administrators are
 * unrestricted (same policy as `societyAccess`); everyone else may only act on
 * their own society's reports. Fails closed when either society is missing.
 */
const isReportInCallerScope = (user, report) =>
  user.isSuperAdmin || ownsSociety(user, report.societyId);

const reportNotFound = (res) => notFound(res, "Report not found");

const invalidState = (res, message) =>
  res.status(422).json({
    success: false,
    error: { code: "INVALID_STATE", message },
  });

const permissionDenied = (res, message) =>
  res.status(403).json({
    success: false,
    error: { code: "PERMISSION_DENIED", message },
  });

/** Image urls from a request value: must be a list of text values. */
function imageRows(images) {
  if (!Array.isArray(images) || images.some((url) => typeof url !== "string")) {
    throw new ValidationError(["Images must be a list of URLs"]);
  }
  return images.map((url, position) => ({ url, position }));
}

/** Scalar report columns from a request body (only the fields that were sent). */
function reportData(body) {
  const data = {};
  for (const field of [
    "title",
    "type",
    "outcome",
    "highlights",
    "takeaways",
    "followUpPlan",
  ]) {
    if (body[field] === undefined) continue;
    // Only plain strings reach Prisma: an object such as { set: "APPROVED" }
    // would be read as a write operator, not a value.
    if (typeof body[field] !== "string") {
      throw new ValidationError([`${field} must be a string`]);
    }
    data[field] = body[field];
  }
  for (const field of ["participants", "beneficiaries"]) {
    if (body[field] !== undefined) data[field] = toInt(body[field]);
  }
  if (body.actualAmountSpent !== undefined) {
    const amount = parseMoney(body.actualAmountSpent);
    if (amount === null) {
      throw new ValidationError([
        "Actual amount spent must be a number of at least 0 with at most two decimal places",
      ]);
    }
    data.actualAmountSpent = amount;
  }
  return data;
}

const reloaded = (id) =>
  prisma.projectReport.findUnique({ where: { id }, include: REPORT_INCLUDE });

/** Tells the society's approvers a report is waiting (inside the report's transaction). */
const notifySubmitted = async (tx, req, report) =>
  notify(tx, {
    recipients: await approversOf(
      tx,
      report.societyId,
      "reports:approve",
      req.user.id,
    ),
    actorId: req.user.id,
    type: "report",
    title: "Report waiting for approval",
    message: `${req.user.name} submitted ${quoted(report.title)}`,
    link: `/reports/${report.id}`,
    societyId: report.societyId,
  });

/**
 * @route   GET /api/project-reports
 * @desc    Get reports (own society; administrators: any)
 * @access  Authenticated users with a society, and administrators
 */
router.get("/", async (req, res, next) => {
  try {
    const { societyId, projectId } = req.query;
    const where = {};

    // AUD-021: administrators may filter by any society. Everyone else is
    // forced to their own stored society; a society named in the query is
    // ignored, and a caller without a society gets no unscoped list.
    if (req.user.isSuperAdmin) {
      if (societyId) {
        if (typeof societyId !== "string" || !isValidId(societyId))
          return invalidId(res);
        where.societyId = societyId;
      }
    } else {
      if (!req.user.societyId) return outOfOwnSociety(res);
      where.societyId = req.user.societyId;
    }
    if (projectId) {
      if (typeof projectId !== "string" || !isValidId(projectId))
        return invalidId(res);
      where.projectId = projectId;
    }
    // anything but a known status is no filter
    if (
      ["DRAFT", "SUBMITTED", "APPROVED", "REJECTED"].includes(req.query.status)
    )
      where.status = req.query.status;

    const page = pagination(req.query);
    const [reports, totalItems] = await Promise.all([
      prisma.projectReport.findMany({
        where,
        include: REPORT_INCLUDE,
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        skip: page.skip,
        take: page.take,
      }),
      prisma.projectReport.count({ where }),
    ]);

    return res.json({
      success: true,
      count: reports.length,
      data: reports.map(reportToApi),
      meta: pageMeta(page, totalItems),
    });
  } catch (error) {
    return next(error);
  }
});

/**
 * @route   GET /api/project-reports/project/:projectId
 * @desc    Get reports for a specific project (own society's projects; administrators: any)
 * @access  Authenticated users with a society, and administrators
 */
router.get("/project/:projectId", async (req, res, next) => {
  try {
    if (!isValidId(req.params.projectId)) return invalidId(res);
    const where = { projectId: req.params.projectId };

    // AUD-021: for non-admins the project is resolved from the database and
    // its stored society must be the caller's; an unknown project and a
    // foreign one look the same. Reports are also restricted to the caller's
    // society, so a mismatched legacy report cannot leak through its project.
    if (!req.user.isSuperAdmin) {
      if (!req.user.societyId) return outOfOwnSociety(res);
      const project = await prisma.project.findUnique({
        where: { id: req.params.projectId },
        select: { societyId: true },
      });
      if (!project || !ownsSociety(req.user, project.societyId)) {
        return notFound(res, "Project not found");
      }
      where.societyId = req.user.societyId;
    }

    const reports = await prisma.projectReport.findMany({
      where,
      include: REPORT_INCLUDE,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    });

    return res.json({
      success: true,
      count: reports.length,
      data: reports.map(reportToApi),
    });
  } catch (error) {
    return next(error);
  }
});

/**
 * @route   GET /api/project-reports/:id
 * @desc    Get report by ID (own society's reports; administrators: any)
 * @access  Authenticated users with a society, and administrators
 */
router.get("/:id", async (req, res, next) => {
  try {
    if (!isValidId(req.params.id)) return invalidId(res);
    const report = await reloaded(req.params.id);

    // AUD-021: a report outside the caller's scope is indistinguishable from
    // a nonexistent one.
    if (!report || !isReportInCallerScope(req.user, report)) {
      return reportNotFound(res);
    }

    return res.json({ success: true, data: reportToApi(report) });
  } catch (error) {
    return next(error);
  }
});

/**
 * @route   POST /api/project-reports
 * @desc    Create new project report
 * @access  Society Office Bearers / Admin
 */
router.post(
  "/",
  requirePermission("reports", "create"),
  societyAccess,
  async (req, res, next) => {
    try {
      const body = req.body || {};
      const { societyId, projectId, content, description } = body;

      const finalSocietyId = societyId || req.user.societyId;
      if (!finalSocietyId) {
        return res
          .status(400)
          .json({ success: false, message: "Society ID is required" });
      }
      if (typeof finalSocietyId !== "string" || !isValidId(finalSocietyId)) {
        return invalidId(res);
      }

      // If projectId is provided, check if it exists
      if (projectId) {
        if (typeof projectId !== "string" || !isValidId(projectId))
          return invalidId(res);
        const project = await prisma.project.findUnique({
          where: { id: projectId },
        });
        if (!project) return notFound(res, "Project not found");
        // AUD-021: a report belongs to its project's society, for every
        // caller including administrators. The project's society is the
        // stored one, never a client-supplied value.
        if (project.societyId !== finalSocietyId) {
          return res.status(400).json({
            success: false,
            message: "Project does not belong to the report's society",
          });
        }
      }

      const data = reportData(body);
      const images =
        body.images !== undefined
          ? { images: { create: imageRows(body.images) } }
          : {};
      const { created, notifications } = await prisma.$transaction(
        async (tx) => {
          const row = await tx.projectReport.create({
            data: {
              ...data,
              description: cleanRichText(description || content || ""),
              type: data.type || "general",
              societyId: finalSocietyId,
              projectId: projectId || null,
              createdById: req.user.id,
              status: "SUBMITTED",
              ...images,
            },
            include: REPORT_INCLUDE,
          });
          return {
            created: row,
            notifications: await notifySubmitted(tx, req, row),
          };
        },
      );
      deliver(req.app.get("io"), notifications);

      return res
        .status(201)
        .json({ success: true, data: reportToApi(created) });
    } catch (error) {
      if (error.code === "P2003") {
        return notFound(res, "Society not found");
      }
      return next(error);
    }
  },
);

/**
 * @route   PATCH /api/project-reports/:id
 * @desc    Update project report
 * @access  Society Office Bearers / Admin
 */
router.patch(
  "/:id",
  requirePermission("reports", "edit"),
  societyAccess,
  async (req, res, next) => {
    try {
      if (!isValidId(req.params.id)) return invalidId(res);
      const body = req.body || {};
      const { content, description, status } = body;

      const report = await prisma.projectReport.findUnique({
        where: { id: req.params.id },
      });
      if (!report) return reportNotFound(res);

      if (!isReportInCallerScope(req.user, report)) {
        return outOfOwnSociety(res);
      }

      if (report.status === "APPROVED") {
        return invalidState(res, "Approved reports cannot be edited");
      }

      if (status === "APPROVED" || status === "REJECTED") {
        return permissionDenied(
          res,
          "Reports cannot be approved or rejected through PATCH",
        );
      }

      const data = reportData(body);
      if (description !== undefined)
        data.description = cleanRichText(description);
      else if (content !== undefined) data.description = cleanRichText(content);
      if (status !== undefined) {
        if (status !== "DRAFT" && status !== "SUBMITTED") {
          throw new ValidationError(["status must be DRAFT or SUBMITTED"]);
        }
        data.status = status;
      }
      if (
        (description !== undefined && typeof description !== "string") ||
        (content !== undefined && typeof content !== "string")
      ) {
        throw new ValidationError(["description must be a string"]);
      }
      const images =
        body.images !== undefined ? imageRows(body.images) : undefined;

      // The "not approved" check is repeated in the write, so an approval that
      // lands between the read above and this write cannot be overwritten.
      let notifications = [];
      const changed = await prisma.$transaction(async (tx) => {
        // Two overlapping submits must not both count as the one that submitted it.
        const [before] =
          await tx.$queryRaw`SELECT status::text AS status FROM project_reports WHERE id = ${report.id}::uuid FOR UPDATE`;
        const { count } = await tx.projectReport.updateMany({
          where: { id: report.id, status: { not: "APPROVED" } },
          data: { ...data, editedByIds: { push: req.user.id } },
        });
        if (count === 0) return false;
        if (images) {
          // images live in their own table: mark the report itself as changed
          await tx.projectReport.update({
            where: { id: report.id },
            data: { updatedAt: new Date() },
          });
          await tx.projectReportImage.deleteMany({
            where: { reportId: report.id },
          });
          await tx.projectReportImage.createMany({
            data: images.map((image) => ({ ...image, reportId: report.id })),
          });
        }
        if (data.status === "SUBMITTED" && before?.status !== "SUBMITTED") {
          // As stored now: it may have been renamed since it was looked up.
          notifications = await notifySubmitted(
            tx,
            req,
            await tx.projectReport.findUnique({ where: { id: report.id } }),
          );
        }
        return true;
      });
      if (!changed)
        return invalidState(res, "Approved reports cannot be edited");
      deliver(req.app.get("io"), notifications);

      return res.json({
        success: true,
        data: reportToApi(await reloaded(report.id)),
      });
    } catch (error) {
      return next(error);
    }
  },
);

/**
 * @route   DELETE /api/project-reports/:id
 * @desc    Delete project report
 * @access  Society Office Bearers / Admin
 */
router.delete(
  "/:id",
  requirePermission("reports", "delete"),
  societyAccess,
  async (req, res, next) => {
    try {
      if (!isValidId(req.params.id)) return invalidId(res);
      const report = await prisma.projectReport.findUnique({
        where: { id: req.params.id },
      });
      if (!report) return reportNotFound(res);

      if (!isReportInCallerScope(req.user, report)) {
        return outOfOwnSociety(res);
      }

      if (report.status === "APPROVED") {
        return invalidState(res, "Approved reports cannot be deleted");
      }

      const { count } = await prisma.projectReport.deleteMany({
        where: { id: report.id, status: { not: "APPROVED" } },
      });
      if (count === 0) {
        return invalidState(res, "Approved reports cannot be deleted");
      }

      return res.json({
        success: true,
        message: "Report deleted successfully",
      });
    } catch (error) {
      return next(error);
    }
  },
);

/**
 * @route   POST /api/project-reports/:id/approve
 * @desc    Approve a project report (requires reports:approve, own society, not author)
 * @access  reports:approve AND (Admin or Own Society)
 */
router.post(
  "/:id/approve",
  requirePermission("reports", "approve"),
  societyAccess,
  async (req, res, next) => {
    try {
      if (!isValidId(req.params.id)) return invalidId(res);
      const report = await prisma.projectReport.findUnique({
        where: { id: req.params.id },
      });
      if (!report) return reportNotFound(res);

      if (!isReportInCallerScope(req.user, report)) {
        return outOfOwnSociety(res);
      }

      if (report.createdById && report.createdById === req.user.id) {
        return permissionDenied(res, "You cannot approve your own report");
      }

      // Changing a report and then approving it is the same as approving your own.
      if (!req.user.isSuperAdmin && report.editedByIds.includes(req.user.id)) {
        return permissionDenied(res, "You cannot approve a report you edited");
      }

      // The version the approver read, so nothing they have not seen gets approved.
      const seen = req.body?.updatedAt;
      if (typeof seen !== "string" || Number.isNaN(Date.parse(seen))) {
        throw new ValidationError([
          "updatedAt of the report you read is required",
        ]);
      }
      if (
        report.status !== "APPROVED" &&
        Date.parse(seen) !== report.updatedAt.getTime()
      ) {
        return invalidState(
          res,
          "The report changed after you opened it; check it again",
        );
      }

      // Only one of two simultaneous approvals can change the row.
      const notifications = await prisma.$transaction(async (tx) => {
        const { count } = await tx.projectReport.updateMany({
          where: {
            id: report.id,
            status: { not: "APPROVED" },
            updatedAt: report.updatedAt,
          },
          data: {
            status: "APPROVED",
            approvedById: req.user.id,
            approvedAt: new Date(),
          },
        });
        if (count === 0) return null;
        const { title } = await tx.projectReport.findUnique({
          where: { id: report.id },
          select: { title: true },
        });
        return notify(tx, {
          recipients: [report.createdById],
          actorId: req.user.id,
          type: "report",
          title: "Report approved",
          message: `${req.user.name} approved ${quoted(title)}`,
          link: `/reports/${report.id}`,
          societyId: report.societyId,
        });
      });
      if (!notifications)
        return invalidState(res, "Report was approved or changed meanwhile");
      deliver(req.app.get("io"), notifications);

      return res.json({
        success: true,
        data: reportToApi(await reloaded(report.id)),
      });
    } catch (error) {
      return next(error);
    }
  },
);

module.exports = router;
