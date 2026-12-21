const express = require("express");
const { prisma } = require("../config/prisma");
const { isValidId } = require("../db/ids");
const { toDate } = require("../db/coerce");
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
const { PROJECT_INCLUDE, projectToApi } = require("../services/projects");

const {
  societyFilter,
  canSeeSociety,
  NO_SOCIETY,
} = require("../utils/societyScope");

const router = express.Router();

// All routes require authentication
router.use(authenticate);

const projectNotFound = (res) => notFound(res, "Project not found");

const UPDATE_FIELDS = [
  "title",
  "category",
  "sanctioningBody",
  "amountSanctioned",
  "startDate",
  "status",
  "description",
];

/** Request values as column values (money validated, dates coerced). */
function projectData(body, fields) {
  const data = {};
  for (const field of fields) {
    if (body[field] === undefined) continue;
    let value = body[field];
    if (field === "amountSanctioned") {
      const amount = parseMoney(value);
      if (amount === null) {
        throw new ValidationError([
          "Amount sanctioned must be a number of at least 0 with at most two decimal places",
        ]);
      }
      value = amount;
    }
    if (field === "startDate") value = toDate(value);
    data[field] = value;
  }
  return data;
}

/**
 * @route   GET /api/projects
 * @desc    Get all projects (read access for all)
 * @access  All authenticated users
 */
router.get("/", async (req, res, next) => {
  try {
    const { societyId, category, status } = req.query;

    const where = await societyFilter(req.user, societyId);
    if (
      where.societyId !== undefined &&
      where.societyId !== NO_SOCIETY &&
      !isValidId(String(where.societyId))
    ) {
      return invalidId(res);
    }
    // A value that is not text (or not a known category/status) matches no project.
    for (const [field, value] of [
      ["category", category],
      ["status", status],
    ]) {
      if (value === undefined || value === "") continue;
      if (typeof value !== "string") return emptyPage(res, req.query);
      where[field] = value;
    }

    const page = pagination(req.query);
    let rows;
    let totalItems;
    try {
      [rows, totalItems] = await Promise.all([
        prisma.project.findMany({
          where,
          include: PROJECT_INCLUDE,
          orderBy: [{ startDate: "desc" }, { id: "desc" }],
          skip: page.skip,
          take: page.take,
        }),
        prisma.project.count({ where }),
      ]);
    } catch (error) {
      // An unknown category or status value is "no matches", as it always was.
      if (error.name === "PrismaClientValidationError")
        return emptyPage(res, req.query);
      throw error;
    }

    return res.json({
      success: true,
      count: rows.length,
      data: rows.map(projectToApi),
      meta: pageMeta(page, totalItems),
    });
  } catch (error) {
    return next(error);
  }
});

function emptyPage(res, query) {
  const page = pagination(query);
  return res.json({
    success: true,
    count: 0,
    data: [],
    meta: pageMeta(page, 0),
  });
}

/**
 * @route   GET /api/projects/:id
 * @desc    Get project by ID
 * @access  All authenticated users
 */
router.get("/:id", async (req, res, next) => {
  try {
    if (!isValidId(req.params.id)) return invalidId(res);
    const project = await prisma.project.findUnique({
      where: { id: req.params.id },
      include: PROJECT_INCLUDE,
    });

    // Another society's record is reported as missing, so an id reveals nothing.
    if (!project || !(await canSeeSociety(req.user, project.societyId))) {
      return projectNotFound(res);
    }

    return res.json({
      success: true,
      data: projectToApi(project),
    });
  } catch (error) {
    return next(error);
  }
});

/**
 * @route   POST /api/projects
 * @desc    Create new project
 * @access  Admin or Own Office Bearer
 */
router.post(
  "/",
  requirePermission("projects", "create"),
  societyAccess,
  async (req, res, next) => {
    try {
      const body = req.body || {};

      // For office bearers, use their society if not specified
      const targetSocietyId = body.societyId || req.user.societyId;

      if (!targetSocietyId) {
        return res.status(400).json({
          success: false,
          message: "Society ID is required",
        });
      }
      if (typeof targetSocietyId !== "string" || !isValidId(targetSocietyId)) {
        return invalidId(res);
      }

      if (body.amountSanctioned === undefined) {
        throw new ValidationError(["Path `amountSanctioned` is required."]);
      }
      const created = await prisma.project.create({
        data: {
          ...projectData(body, UPDATE_FIELDS),
          status: body.status || "PROPOSED",
          societyId: targetSocietyId,
        },
        include: PROJECT_INCLUDE,
      });

      return res.status(201).json({
        success: true,
        data: projectToApi(created),
      });
    } catch (error) {
      if (error.code === "P2003") {
        return res
          .status(404)
          .json({ success: false, message: "Society not found." });
      }
      return next(error);
    }
  },
);

// The project, after the checks every write makes: 400 malformed id, 404 unknown, 403 for
// another society's project (non-administrators). Returns null after answering.
async function loadForWrite(req, res) {
  if (!isValidId(req.params.id)) {
    invalidId(res);
    return null;
  }
  const project = await prisma.project.findUnique({
    where: { id: req.params.id },
  });
  if (!project) {
    projectNotFound(res);
    return null;
  }
  // Check society access for non-super-admin users
  if (!req.user.isSuperAdmin && !ownsSociety(req.user, project.societyId)) {
    outOfOwnSociety(res);
    return null;
  }
  return project;
}

async function updateProject(req, res, next) {
  try {
    const project = await loadForWrite(req, res);
    if (!project) return undefined;

    const updated = await prisma.project.update({
      where: { id: project.id },
      data: projectData(req.body || {}, UPDATE_FIELDS),
      include: PROJECT_INCLUDE,
    });

    return res.json({
      success: true,
      data: projectToApi(updated),
    });
  } catch (error) {
    return next(error);
  }
}

/**
 * @route   PUT /api/projects/:id
 * @desc    Update project
 * @access  Admin or Own Office Bearer
 */
router.put(
  "/:id",
  requirePermission("projects", "edit"),
  societyAccess,
  updateProject,
);

router.patch(
  "/:id",
  requirePermission("projects", "edit"),
  societyAccess,
  updateProject,
);

/**
 * @route   DELETE /api/projects/:id
 * @desc    Delete project
 * @access  Admin or Own Office Bearer
 */
router.delete(
  "/:id",
  requirePermission("projects", "delete"),
  societyAccess,
  async (req, res, next) => {
    try {
      const project = await loadForWrite(req, res);
      if (!project) return undefined;

      // Reports and board cards that pointed at the project keep existing (link cleared).
      await prisma.project.deleteMany({ where: { id: project.id } });

      return res.json({
        success: true,
        message: "Project deleted",
      });
    } catch (error) {
      return next(error);
    }
  },
);

module.exports = router;
