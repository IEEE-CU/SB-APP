const express = require("express");
const { prisma } = require("../config/prisma");
const { authenticate } = require("../middleware/auth");
const { isValidId } = require("../db/ids");
const { toDate } = require("../db/coerce");

const router = express.Router();
router.use(authenticate);

const STATUSES = [
  "NOT_STARTED",
  "IN_PROGRESS",
  "COMPLETED",
  "ON_HOLD",
  "CANCELLED",
];
const PRIORITIES = ["LOW", "MEDIUM", "HIGH", "URGENT"];

const INCLUDE = { blockedBy: { select: { blockerId: true } } };

/** A task row in the shape the API always had: blockedBy is a plain list of task ids. */
const taskToApi = (row) => {
  const { blockedBy, ...rest } = row;
  return { ...rest, blockedBy: (blockedBy || []).map((b) => b.blockerId) };
};

const bad = (res, errors) =>
  res.status(400).json({ success: false, message: "Validation Error", errors });

// Request fields are checked for type before they reach Prisma: an object such as
// { set: "COMPLETED" } would otherwise be read as a write operator, not a value.
const stringFields = ["title", "description", "categoryName", "categoryColor"];

/** Returns a list of problems with the fields present in `body` (empty when fine). */
const checkFields = (body) => {
  const errors = [];
  for (const f of stringFields) {
    if (body[f] !== undefined && typeof body[f] !== "string")
      errors.push(`${f} must be a string`);
  }
  if (body.status !== undefined && !STATUSES.includes(body.status))
    errors.push(`status must be one of ${STATUSES.join(", ")}`);
  if (body.priority !== undefined && !PRIORITIES.includes(body.priority))
    errors.push(`priority must be one of ${PRIORITIES.join(", ")}`);
  if (body.completed !== undefined && typeof body.completed !== "boolean")
    errors.push("completed must be a boolean");
  if (
    body.dueDate !== undefined &&
    body.dueDate !== null &&
    body.dueDate !== ""
  ) {
    const d = toDate(body.dueDate);
    if (!(d instanceof Date) || Number.isNaN(d.getTime()))
      errors.push("dueDate must be a valid date");
  }
  return errors;
};

const dueDateOf = (value) =>
  value === undefined || value === null || value === "" ? null : toDate(value);

// blockedBy may only name the caller's own tasks (400 otherwise), so a task cannot
// be linked to, or probe the existence of, someone else's. Returns the unique,
// lower-cased ids, or null when the value is not acceptable.
const validBlockedBy = async (req, value, ownId) => {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value) || value.length > 100) return null;
  if (!value.every((id) => typeof id === "string" && isValidId(id)))
    return null;
  const unique = [...new Set(value.map((id) => id.toLowerCase()))];
  if (ownId && unique.includes(ownId)) return null;
  if (unique.length === 0) return [];
  const count = await prisma.task.count({
    where: { id: { in: unique }, userId: req.user.id },
  });
  return count === unique.length ? unique : null;
};
const invalidBlockedBy = (res) =>
  res.status(400).json({
    success: false,
    message: "blockedBy must list ids of your own tasks",
  });

// AUD (task mass assignment): the only fields a caller may change on their own
// task. userId (ownership) and societyId (scope) are deliberately absent: tasks
// are personal (every read is filtered by userId) and no workflow reassigns or
// moves them. Anything else in the body is ignored.
const UPDATABLE_FIELDS = [
  "title",
  "description",
  "status",
  "priority",
  "dueDate",
  "categoryName",
  "categoryColor",
  "completed",
];

/**
 * @route   GET /api/tasks
 * @desc    Get personal tasks for current user
 */
router.get("/", async (req, res, next) => {
  try {
    const { societyId, categoryName, status } = req.query;
    const where = { userId: req.user.id };

    if (societyId !== undefined && societyId !== "") {
      if (typeof societyId !== "string" || !isValidId(societyId))
        return res
          .status(400)
          .json({ success: false, message: "Invalid ID format." });
      where.societyId = societyId.toLowerCase();
    }
    if (categoryName) {
      if (typeof categoryName !== "string")
        return bad(res, ["categoryName must be a string"]);
      where.categoryName = categoryName;
    }
    if (status) {
      if (!STATUSES.includes(status))
        return bad(res, [`status must be one of ${STATUSES.join(", ")}`]);
      where.status = status;
    }

    const rows = await prisma.task.findMany({
      where,
      include: INCLUDE,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    });
    res.json({
      success: true,
      count: rows.length,
      data: rows.map(taskToApi),
    });
  } catch (error) {
    next(error);
  }
});

/**
 * @route   POST /api/tasks
 * @desc    Create a new task
 */
router.post("/", async (req, res, next) => {
  try {
    const body = req.body && typeof req.body === "object" ? req.body : {};
    const { title, societyId, blockedBy } = body;

    if (!title) {
      return res
        .status(400)
        .json({ success: false, message: "Task title is required" });
    }
    const problems = checkFields(body);
    if (problems.length) return bad(res, problems);

    const blockers = await validBlockedBy(req, blockedBy);
    if (blockers === null) return invalidBlockedBy(res);

    // Society policy for new tasks (Task.societyId is required):
    //   - a society named in the body must be well formed (400) and exist (404);
    //   - administrators may use any existing society;
    //   - everyone else may use only their own stored society (403 otherwise),
    //     and a caller with no society cannot create tasks (403);
    //   - with no society in the body, the caller's own society is used; an
    //     administrator with none must name one (400). No default is ever invented.
    // The caller's society comes from the user record loaded by authenticate,
    // never from the request.
    const isAdmin = Boolean(req.user.isSuperAdmin);
    const ownSocietyId = req.user.societyId || undefined;
    const noSociety = () =>
      res.status(403).json({
        success: false,
        message: "You must belong to a society to create tasks",
      });

    let targetSocietyId;
    if (societyId) {
      if (typeof societyId !== "string" || !isValidId(societyId)) {
        return res
          .status(400)
          .json({ success: false, message: "Invalid ID format." });
      }
      const wanted = societyId.toLowerCase();
      const exists = await prisma.society.findUnique({
        where: { id: wanted },
        select: { id: true },
      });
      if (!exists) {
        return res
          .status(404)
          .json({ success: false, message: "Society not found." });
      }
      if (!isAdmin) {
        if (!ownSocietyId) return noSociety();
        if (wanted !== ownSocietyId.toLowerCase()) {
          return res.status(403).json({
            success: false,
            message: "Access restricted to your own society",
          });
        }
      }
      targetSocietyId = wanted;
    } else if (ownSocietyId) {
      targetSocietyId = ownSocietyId;
    } else if (isAdmin) {
      return res
        .status(400)
        .json({ success: false, message: "Society ID is required" });
    } else {
      return noSociety();
    }

    const status = body.status || "NOT_STARTED";
    const row = await prisma.task.create({
      data: {
        userId: req.user.id,
        societyId: targetSocietyId,
        title,
        description: body.description || "",
        status,
        completed: status === "COMPLETED" || body.completed === true,
        priority: body.priority || "MEDIUM",
        dueDate: dueDateOf(body.dueDate),
        categoryName: body.categoryName || "General",
        categoryColor: body.categoryColor || "#3b82f6",
        blockedBy: {
          create: blockers.map((blockerId) => ({ blockerId })),
        },
      },
      include: INCLUDE,
    });

    res.status(201).json({ success: true, data: taskToApi(row) });
  } catch (error) {
    next(error);
  }
});

/**
 * @route   PUT /api/tasks/:id
 * @route   PATCH /api/tasks/:id
 * @desc    Update task status or fields
 */
const updateTask = async (req, res, next) => {
  try {
    const notFound = () =>
      res.status(404).json({ success: false, message: "Task not found" });
    if (!isValidId(req.params.id))
      return res
        .status(400)
        .json({ success: false, message: "Invalid ID format." });
    const id = req.params.id.toLowerCase();

    const task = await prisma.task.findFirst({
      where: { id, userId: req.user.id },
    });
    if (!task) return notFound();

    const body = req.body && typeof req.body === "object" ? req.body : {};
    const has = (k) => Object.prototype.hasOwnProperty.call(body, k);

    const problems = checkFields(body);
    if (problems.length) return bad(res, problems);
    if (has("title") && !body.title) return bad(res, ["title is required"]);

    let blockers;
    if (has("blockedBy")) {
      blockers = await validBlockedBy(req, body.blockedBy, id);
      if (blockers === null) return invalidBlockedBy(res);
    }

    const data = {};
    for (const field of UPDATABLE_FIELDS) {
      if (!has(field)) continue;
      data[field] = field === "dueDate" ? dueDateOf(body[field]) : body[field];
    }
    // Setting a status keeps `completed` in step unless the caller sets both.
    if (has("status")) {
      if (body.status === "COMPLETED") data.completed = true;
      else if (!has("completed")) data.completed = false;
    } else if (body.completed === false && task.status === "COMPLETED") {
      data.status = "IN_PROGRESS";
    }

    // The task and its blocker list change together or not at all.
    const row = await prisma.$transaction(async (tx) => {
      // Lock the task so two concurrent blocker replacements do not merge into a union.
      await tx.$queryRaw`SELECT id FROM tasks WHERE id = ${id}::uuid FOR UPDATE`;
      if (blockers) {
        await tx.taskBlocker.deleteMany({ where: { taskId: id } });
        if (blockers.length)
          await tx.taskBlocker.createMany({
            data: blockers.map((blockerId) => ({ taskId: id, blockerId })),
          });
      }
      return tx.task.update({ where: { id }, data, include: INCLUDE });
    });

    res.json({ success: true, data: taskToApi(row) });
  } catch (error) {
    next(error);
  }
};

router.put("/:id", updateTask);
router.patch("/:id", updateTask);

/**
 * @route   DELETE /api/tasks/:id
 * @desc    Delete a task
 */
router.delete("/:id", async (req, res, next) => {
  try {
    const notFound = () =>
      res.status(404).json({ success: false, message: "Task not found" });
    if (!isValidId(req.params.id))
      return res
        .status(400)
        .json({ success: false, message: "Invalid ID format." });
    const { count } = await prisma.task.deleteMany({
      where: { id: req.params.id.toLowerCase(), userId: req.user.id },
    });
    if (!count) return notFound();
    res.json({ success: true, message: "Task deleted" });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
