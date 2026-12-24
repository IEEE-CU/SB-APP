const express = require("express");
const router = express.Router({ mergeParams: true });
const { authenticate } = require("../middleware/auth");
const {
  requirePermission,
  attachScope,
  isSocietyInScope,
} = require("../middleware/rbac");
const { prisma } = require("../config/prisma");
const { isValidId } = require("../db/ids");
const { toDate, toInt } = require("../db/coerce");

// Fields a caller may update via PUT /sprints/:sprintId. Deliberately
// excludes `societyId` so an edit cannot be used to relocate a sprint past
// the authorization check already performed against its original society.
const EDITABLE_SPRINT_FIELDS = [
  "name",
  "goal",
  "startDate",
  "endDate",
  "status",
  "totalPoints",
  "completedPoints",
];

const SPRINT_STATUSES = ["planned", "active", "completed"];
const MILESTONE_STATUSES = ["pending", "in_progress", "achieved"];

const outOfScope = (res, what = "society") =>
  res.status(403).json({
    success: false,
    message: `Access denied. You do not have access to this ${what}.`,
  });
const invalidId = (res) =>
  res.status(400).json({ success: false, message: "Invalid ID format." });
const invalid = (res, errors) =>
  res.status(400).json({ success: false, message: "Validation Error", errors });

/**
 * The sprint or milestone named in the URL, if the caller's scope covers its own society.
 * Otherwise the error response is sent and null returned.
 */
async function findForWrite(req, res, model) {
  const raw = req.params[`${model}Id`];
  if (!isValidId(raw)) {
    invalidId(res);
    return null;
  }
  const row = await prisma[model].findUnique({
    where: { id: raw.toLowerCase() },
  });
  if (!row) {
    res.status(404).json({
      success: false,
      message: `${model === "sprint" ? "Sprint" : "Milestone"} not found`,
    });
    return null;
  }
  if (!isSocietyInScope(req, row.societyId)) {
    outOfScope(res, model);
    return null;
  }
  return row;
}

/**
 * Checks the fields present in `body` and returns { errors, data }. Every value is
 * type-checked, so an object such as { set: "active" } is never read by Prisma as a
 * write operator.
 */
function parseFields(body, { strings, dates, enums, ints }) {
  const errors = [];
  const data = {};
  for (const f of strings) {
    if (body[f] === undefined) continue;
    if (typeof body[f] !== "string") errors.push(`${f} must be a string`);
    else data[f] = body[f];
  }
  for (const f of dates) {
    if (body[f] === undefined) continue;
    const d = toDate(body[f]);
    if (body[f] === null || !(d instanceof Date) || Number.isNaN(d.getTime()))
      errors.push(`${f} must be a valid date`);
    else data[f] = d;
  }
  for (const [f, allowed] of Object.entries(enums)) {
    if (body[f] === undefined) continue;
    if (!allowed.includes(body[f]))
      errors.push(`${f} must be one of ${allowed.join(", ")}`);
    else data[f] = body[f];
  }
  for (const f of ints) {
    if (body[f] === undefined) continue;
    const n = toInt(body[f]);
    if (!Number.isInteger(n) || n < 0 || n > 1_000_000)
      errors.push(`${f} must be a non-negative whole number`);
    else data[f] = n;
  }
  return { errors, data };
}

const SPRINT_RULES = {
  strings: ["name", "goal"],
  dates: ["startDate", "endDate"],
  enums: { status: SPRINT_STATUSES },
  ints: ["totalPoints", "completedPoints"],
};
const MILESTONE_RULES = {
  strings: ["title", "description"],
  dates: ["dueDate"],
  enums: { status: MILESTONE_STATUSES },
  ints: [],
};

// GET /api/v1/societies/:societyId/sprints
router.get(
  "/sprints",
  authenticate,
  requirePermission("community_hub", "view"),
  attachScope("societyId"),
  async (req, res, next) => {
    try {
      if (!isSocietyInScope(req, req.params.societyId)) return outOfScope(res);
      if (!isValidId(req.params.societyId)) return invalidId(res);
      const sprints = await prisma.sprint.findMany({
        where: { societyId: req.params.societyId.toLowerCase() },
        orderBy: [{ startDate: "desc" }, { id: "desc" }],
      });
      res.json({ success: true, count: sprints.length, data: sprints });
    } catch (err) {
      next(err);
    }
  },
);

// POST /api/v1/societies/:societyId/sprints
router.post(
  "/sprints",
  authenticate,
  requirePermission("community_hub", "create"),
  attachScope("societyId"),
  async (req, res, next) => {
    try {
      if (!isSocietyInScope(req, req.params.societyId)) return outOfScope(res);
      if (!isValidId(req.params.societyId)) return invalidId(res);
      const body = req.body && typeof req.body === "object" ? req.body : {};
      // Points are not accepted at creation (they were always ignored here).
      const { errors, data } = parseFields(
        { ...body, totalPoints: undefined, completedPoints: undefined },
        SPRINT_RULES,
      );
      if (body.startDate === undefined) errors.push("startDate is required");
      if (body.endDate === undefined) errors.push("endDate is required");
      if (errors.length) return invalid(res, errors);
      if (data.endDate < data.startDate)
        return invalid(res, ["endDate must not be before startDate"]);

      let sprint;
      try {
        sprint = await prisma.sprint.create({
          data: {
            ...data,
            status: data.status || "planned",
            societyId: req.params.societyId.toLowerCase(),
          },
        });
      } catch (err) {
        if (err.code === "P2003")
          return res
            .status(404)
            .json({ success: false, message: "Society not found" });
        throw err;
      }
      res.status(201).json({ success: true, data: sprint });
    } catch (err) {
      next(err);
    }
  },
);

// PUT /api/v1/societies/:societyId/sprints/:sprintId
router.put(
  "/sprints/:sprintId",
  authenticate,
  requirePermission("community_hub", "edit"),
  attachScope("societyId"),
  async (req, res, next) => {
    try {
      if (!isValidId(req.params.sprintId)) return invalidId(res);
      const id = req.params.sprintId.toLowerCase();
      const sprint = await prisma.sprint.findUnique({ where: { id } });
      if (!sprint)
        return res
          .status(404)
          .json({ success: false, message: "Sprint not found" });
      if (!isSocietyInScope(req, sprint.societyId))
        return outOfScope(res, "sprint");

      const body = req.body && typeof req.body === "object" ? req.body : {};
      const allowed = {};
      for (const f of EDITABLE_SPRINT_FIELDS)
        if (body[f] !== undefined) allowed[f] = body[f];
      const { errors, data } = parseFields(allowed, SPRINT_RULES);
      if (errors.length) return invalid(res, errors);
      const start = data.startDate || sprint.startDate;
      const end = data.endDate || sprint.endDate;
      if (end < start)
        return invalid(res, ["endDate must not be before startDate"]);

      const updated = await prisma.sprint.update({ where: { id }, data });
      res.json({ success: true, data: updated });
    } catch (err) {
      next(err);
    }
  },
);

// GET /api/v1/societies/:societyId/milestones
router.get(
  "/milestones",
  authenticate,
  requirePermission("community_hub", "view"),
  attachScope("societyId"),
  async (req, res, next) => {
    try {
      if (!isSocietyInScope(req, req.params.societyId)) return outOfScope(res);
      if (!isValidId(req.params.societyId)) return invalidId(res);
      const milestones = await prisma.milestone.findMany({
        where: { societyId: req.params.societyId.toLowerCase() },
        orderBy: [{ dueDate: "asc" }, { id: "asc" }],
      });
      res.json({ success: true, count: milestones.length, data: milestones });
    } catch (err) {
      next(err);
    }
  },
);

// POST /api/v1/societies/:societyId/milestones
router.post(
  "/milestones",
  authenticate,
  requirePermission("community_hub", "create"),
  attachScope("societyId"),
  async (req, res, next) => {
    try {
      if (!isSocietyInScope(req, req.params.societyId)) return outOfScope(res);
      if (!isValidId(req.params.societyId)) return invalidId(res);
      const body = req.body && typeof req.body === "object" ? req.body : {};
      const { errors, data } = parseFields(body, MILESTONE_RULES);
      if (body.dueDate === undefined) errors.push("dueDate is required");
      if (errors.length) return invalid(res, errors);

      let milestone;
      try {
        milestone = await prisma.milestone.create({
          data: {
            ...data,
            status: data.status || "pending",
            societyId: req.params.societyId.toLowerCase(),
          },
        });
      } catch (err) {
        if (err.code === "P2003")
          return res
            .status(404)
            .json({ success: false, message: "Society not found" });
        throw err;
      }
      res.status(201).json({ success: true, data: milestone });
    } catch (err) {
      next(err);
    }
  },
);

// PUT /api/v1/societies/:societyId/milestones/:milestoneId
router.put(
  "/milestones/:milestoneId",
  authenticate,
  requirePermission("community_hub", "edit"),
  attachScope("societyId"),
  async (req, res, next) => {
    try {
      const found = await findForWrite(req, res, "milestone");
      if (!found) return undefined;
      const body = req.body && typeof req.body === "object" ? req.body : {};
      const { errors, data } = parseFields(body, MILESTONE_RULES);
      if (errors.length) return invalid(res, errors);
      const updated = await prisma.milestone.update({
        where: { id: found.id },
        data,
      });
      return res.json({ success: true, data: updated });
    } catch (err) {
      return next(err);
    }
  },
);

// DELETE /api/v1/societies/:societyId/(sprints|milestones)/:id
for (const [path, model] of [
  ["/sprints/:sprintId", "sprint"],
  ["/milestones/:milestoneId", "milestone"],
]) {
  router.delete(
    path,
    authenticate,
    requirePermission("community_hub", "delete"),
    attachScope("societyId"),
    async (req, res, next) => {
      try {
        const found = await findForWrite(req, res, model);
        if (!found) return undefined;
        await prisma[model].deleteMany({ where: { id: found.id } });
        return res.json({ success: true });
      } catch (err) {
        return next(err);
      }
    },
  );
}

// Exposed for unit testing the PUT /sprints/:sprintId allow-list without a DB.
router.EDITABLE_SPRINT_FIELDS = EDITABLE_SPRINT_FIELDS;

module.exports = router;
