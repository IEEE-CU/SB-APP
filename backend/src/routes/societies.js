const express = require("express");
const { prisma } = require("../config/prisma");
const { isValidId } = require("../db/ids");
const { lockSociety } = require("../db/locks");
const { parseMoney } = require("../db/money");
const { toApi } = require("../db/serialize");
const {
  authenticate,
  adminOnly,
  societyAccessByParam,
} = require("../middleware/auth");
const { parseLimit } = require("../utils/pagination");
const { requirePermission, isGrantingLevel } = require("../middleware/rbac");
const { resolvePermissions } = require("../services/resolvePermissions");
const {
  CHILD_ORDER,
  SOCIETY_INCLUDE,
  childToApi,
  societyToApi,
  balanceFrom,
  approvedTotals,
  calculateBalance,
} = require("../services/societies");

// Every society-guarded route in this router declares the target society as
// `:id`. The shared `societyAccess` guard only reads `:societyId` and falls
// back to the caller's own society, which let any office bearer act on any
// society (AUD-018), so authorize against `:id` explicitly.
const societyAccess = societyAccessByParam("id");

const { canSeeSociety } = require("../utils/societyScope");

const router = express.Router();

// All routes require authentication
router.use(authenticate);

const invalidId = (res) =>
  res.status(400).json({ success: false, message: "Invalid ID format." });
const societyNotFound = (res) =>
  res.status(404).json({ success: false, message: "Society not found" });

/** The society with its office bearers and members, or null (also for a malformed id). */
const loadSociety = (id) =>
  isValidId(id)
    ? prisma.society.findUnique({
        where: { id },
        include: SOCIETY_INCLUDE,
      })
    : null;

/**
 * Member rosters and office-bearer phone numbers are visible only to the
 * target society's own users (User.societyId) and administrators. Fails
 * closed when either side has no identifier.
 */
const canSeeSocietyPii = (user, societyId) => {
  if (user && user.isSuperAdmin) return true;
  const own = user && user.societyId ? String(user.societyId) : null;
  return own !== null && own === (societyId ? String(societyId) : null);
};

/** Office bearers without their phone numbers (names, positions, emails stay). */
const withoutPhones = (officeBearers) =>
  officeBearers.map((ob) => {
    const plain = { ...ob };
    delete plain.phone;
    return plain;
  });

/**
 * Returns the society (already in API shape) as the caller may see it.
 * Authorized callers get the object unchanged; others get a copy without
 * `members` and without office-bearer phone numbers. The input is never mutated.
 */
const redactSociety = (society, user) => {
  if (canSeeSocietyPii(user, society.id)) return society;

  const redacted = { ...society };
  delete redacted.members;
  if (Array.isArray(society.officeBearers)) {
    redacted.officeBearers = withoutPhones(society.officeBearers);
  }
  return redacted;
};

/**
 * @route   GET /api/societies
 * @desc    Get all societies with calculated balances
 * @access  All authenticated users (member rosters and office-bearer phone
 *          numbers only for the caller's own society and administrators)
 */
router.get("/", async (req, res, next) => {
  try {
    const { limit = 100, page = 1 } = req.query;

    const parsedLimit = parseLimit(limit);
    const parsedPage = Math.max(parseInt(page, 10) || 1, 1);
    const skip = (parsedPage - 1) * parsedLimit;

    const includeInactive =
      req.query.includeInactive === "true" && req.user && req.user.isSuperAdmin;
    const where = includeInactive ? {} : { isActive: true };

    const [rows, totalItems] = await Promise.all([
      prisma.society.findMany({
        where,
        include: SOCIETY_INCLUDE,
        orderBy: { name: "asc" },
        skip,
        take: parsedLimit,
      }),
      prisma.society.count({ where }),
    ]);

    // One query for every society's approved totals (no per-society round trip).
    const totals = await approvedTotals(rows.map((s) => s.id));

    const societiesWithBalances = await Promise.all(
      rows.map(async (row) => {
        const society = societyToApi(row);
        const redacted = redactSociety(society, req.user);
        // Money is shown only to those who may see this society.
        if (await canSeeSociety(req.user, row.id)) {
          const t = totals.get(row.id);
          return {
            ...redacted,
            balance: balanceFrom(row.budget, t && t.income, t && t.expense),
          };
        }
        const { budget: _hidden, ...withoutBudget } = redacted; // eslint-disable-line no-unused-vars
        return withoutBudget;
      }),
    );

    res.json({
      success: true,
      count: societiesWithBalances.length,
      data: societiesWithBalances,
      meta: {
        page: parsedPage,
        limit: parsedLimit,
        totalItems,
        totalPages: Math.ceil(totalItems / parsedLimit) || 1,
      },
    });
  } catch (error) {
    next(error);
  }
});

/**
 * @route   GET /api/societies/:id
 * @desc    Get society by ID
 * @access  All authenticated users
 */
router.get("/:id", async (req, res, next) => {
  try {
    if (!isValidId(req.params.id)) return invalidId(res);
    const row = await loadSociety(req.params.id);

    if (!row) return societyNotFound(res);

    const data = { ...redactSociety(societyToApi(row), req.user) };
    if (await canSeeSociety(req.user, row.id)) {
      data.balance = await calculateBalance(row.id, row.budget);
    } else {
      delete data.budget;
    }

    res.json({
      success: true,
      data,
    });
  } catch (error) {
    next(error);
  }
});

/** Updates a society and answers with it (404 when it does not exist). */
async function updateSociety(req, res, next, data) {
  try {
    if (!isValidId(req.params.id)) return invalidId(res);
    const exists = await prisma.society.findUnique({
      where: { id: req.params.id },
      select: { id: true },
    });
    if (!exists) return societyNotFound(res);

    const row = await prisma.society.update({
      where: { id: req.params.id },
      data,
      include: SOCIETY_INCLUDE,
    });
    res.json({ success: true, data: societyToApi(row) });
  } catch (error) {
    if (error.code === "P2025") return societyNotFound(res);
    next(error);
  }
}

/**
 * @route   PATCH /api/societies/:id/budget
 * @desc    Update society budget
 * @access  Admin only
 */
router.patch("/:id/budget", adminOnly, async (req, res, next) => {
  const budget = parseMoney(req.body && req.body.budget);
  if (budget === null) {
    return res.status(400).json({
      success: false,
      message: "Valid budget amount required",
    });
  }
  return updateSociety(req, res, next, { budget });
});

/**
 * @route   PATCH /api/societies/:id/logo
 * @desc    Update society logo URL
 * @access  Admin or Own Office Bearer
 */
router.patch(
  "/:id/logo",
  societyAccess,
  adminOrPermission("settings", "edit"),
  (req, res, next) =>
    updateSociety(req, res, next, { logoUrl: (req.body || {}).logoUrl }),
);

/**
 * @route   PATCH /api/societies/:id/signature
 * @desc    Update advisor signature URL
 * @access  Admin or Own Office Bearer
 */
router.patch(
  "/:id/signature",
  societyAccess,
  adminOrPermission("settings", "edit"),
  (req, res, next) =>
    updateSociety(req, res, next, {
      advisorSignatureUrl: (req.body || {}).advisorSignatureUrl,
    }),
);

// ============== OFFICE BEARERS ==============

const OB_FIELDS = ["name", "position", "email", "phone", "termYear"];

/** Office bearer input reduced to its known fields (a body can never inject an id). */
const officeBearerInput = (src, index) => {
  const out = {};
  for (const field of OB_FIELDS) {
    if (src && src[field] !== undefined) out[field] = src[field];
  }
  out.phone = out.phone || "";
  out.termYear = out.termYear || new Date().getFullYear();
  out.sortOrder = index;
  return out;
};

const MEMBER_FIELDS = ["ieeeId", "name", "email", "contactNumber", "grade"];
const memberInput = (src, index) => {
  const out = {};
  for (const field of MEMBER_FIELDS) {
    if (src && src[field] !== undefined) out[field] = src[field];
  }
  out.contactNumber = out.contactNumber || "";
  out.sortOrder = index;
  return out;
};

const listOfficeBearers = async (societyId) =>
  (
    await prisma.officeBearer.findMany({
      where: { societyId },
      orderBy: CHILD_ORDER,
    })
  ).map(childToApi);

const listMembers = async (societyId) =>
  (
    await prisma.societyMember.findMany({
      where: { societyId },
      orderBy: CHILD_ORDER,
    })
  ).map(childToApi);

const nextSortOrder = async (model, societyId) => {
  const { _max } = await prisma[model].aggregate({
    where: { societyId },
    _max: { sortOrder: true },
  });
  return (_max.sortOrder ?? -1) + 1;
};

/** The society id when the society exists, else null. Sends the error itself. */
async function requireSociety(req, res) {
  if (!isValidId(req.params.id)) {
    invalidId(res);
    return null;
  }
  const society = await prisma.society.findUnique({
    where: { id: req.params.id },
    select: { id: true, name: true },
  });
  if (!society) {
    societyNotFound(res);
    return null;
  }
  return society;
}

/**
 * @route   GET /api/societies/:id/office-bearers
 * @desc    Get office bearers for a society
 * @access  All authenticated users
 */
router.get("/:id/office-bearers", async (req, res, next) => {
  try {
    const society = await requireSociety(req, res);
    if (!society) return undefined;

    // Names, positions and emails are visible to all authenticated users;
    // phone numbers only to the society's own users and administrators.
    const officeBearers = await listOfficeBearers(society.id);
    return res.json({
      success: true,
      data: canSeeSocietyPii(req.user, society.id)
        ? officeBearers
        : withoutPhones(officeBearers),
    });
  } catch (error) {
    return next(error);
  }
});

/**
 * @route   POST /api/societies/:id/office-bearers
 * @desc    Add office bearer to society
 * @access  Admin or Own Office Bearer
 */
router.post(
  "/:id/office-bearers",
  societyAccess,
  adminOrPermission("members", "create"),
  async (req, res, next) => {
    try {
      const society = await requireSociety(req, res);
      if (!society) return undefined;

      await prisma.officeBearer.create({
        data: {
          ...officeBearerInput(
            req.body,
            await nextSortOrder("officeBearer", society.id),
          ),
          societyId: society.id,
        },
      });

      return res.status(201).json({
        success: true,
        data: await listOfficeBearers(society.id),
      });
    } catch (error) {
      return next(error);
    }
  },
);

/**
 * @route   PUT /api/societies/:id/office-bearers/:obId
 * @desc    Update office bearer
 * @access  Admin or Own Office Bearer
 */
router.put(
  "/:id/office-bearers/:obId",
  societyAccess,
  adminOrPermission("members", "edit"),
  async (req, res, next) => {
    try {
      const society = await requireSociety(req, res);
      if (!society) return undefined;

      const existing = isValidId(req.params.obId)
        ? await prisma.officeBearer.findFirst({
            where: { id: req.params.obId, societyId: society.id },
            select: { id: true },
          })
        : null;
      if (!existing) {
        return res.status(404).json({
          success: false,
          message: "Office bearer not found",
        });
      }

      // Whitelist updatable fields so a caller can't inject unexpected
      // keys (e.g. id) via the request body.
      const data = {};
      for (const field of OB_FIELDS) {
        if (req.body && req.body[field] !== undefined) {
          data[field] = req.body[field];
        }
      }
      const ob = await prisma.officeBearer.update({
        where: { id: existing.id },
        data,
      });

      return res.json({
        success: true,
        data: childToApi(ob),
      });
    } catch (error) {
      return next(error);
    }
  },
);

/**
 * @route   DELETE /api/societies/:id/office-bearers/:obId
 * @desc    Delete office bearer
 * @access  Admin or Own Office Bearer
 */
router.delete(
  "/:id/office-bearers/:obId",
  societyAccess,
  adminOrPermission("members", "delete"),
  async (req, res, next) => {
    try {
      const society = await requireSociety(req, res);
      if (!society) return undefined;

      if (isValidId(req.params.obId)) {
        await prisma.officeBearer.deleteMany({
          where: { id: req.params.obId, societyId: society.id },
        });
      }

      return res.json({
        success: true,
        message: "Office bearer removed",
      });
    } catch (error) {
      return next(error);
    }
  },
);

// ============== MEMBERS ==============

/**
 * @route   GET /api/societies/:id/members
 * @desc    Get members for a society
 * @access  All authenticated users
 */
router.get("/:id/members", async (req, res, next) => {
  try {
    const society = await requireSociety(req, res);
    if (!society) return undefined;

    // Member rosters are restricted to the society's own users and
    // administrators.
    if (!canSeeSocietyPii(req.user, society.id)) {
      return res.status(403).json({
        success: false,
        message: "Access restricted to your own society",
      });
    }

    return res.json({
      success: true,
      data: await listMembers(society.id),
    });
  } catch (error) {
    return next(error);
  }
});

/**
 * @route   POST /api/societies/:id/members
 * @desc    Add member to society
 * @access  Admin or Own Office Bearer
 */
router.post(
  "/:id/members",
  societyAccess,
  adminOrPermission("members", "create"),
  async (req, res, next) => {
    try {
      const society = await requireSociety(req, res);
      if (!society) return undefined;

      try {
        await prisma.societyMember.create({
          data: {
            ...memberInput(
              req.body,
              await nextSortOrder("societyMember", society.id),
            ),
            societyId: society.id,
          },
        });
      } catch (error) {
        // The unique (society, ieeeId) index is what makes this safe under concurrency.
        if (error.code === "P2002") {
          return res.status(400).json({
            success: false,
            message: "Member with this IEEE ID already exists",
          });
        }
        throw error;
      }

      return res.status(201).json({
        success: true,
        data: await listMembers(society.id),
      });
    } catch (error) {
      return next(error);
    }
  },
);

/**
 * @route   DELETE /api/societies/:id/members/:memberId
 * @desc    Remove member from society
 * @access  Admin or Own Office Bearer
 */
router.delete(
  "/:id/members/:memberId",
  societyAccess,
  adminOrPermission("members", "delete"),
  async (req, res, next) => {
    try {
      const society = await requireSociety(req, res);
      if (!society) return undefined;

      if (isValidId(req.params.memberId)) {
        await prisma.societyMember.deleteMany({
          where: { id: req.params.memberId, societyId: society.id },
        });
      }

      return res.json({
        success: true,
        message: "Member removed",
      });
    } catch (error) {
      return next(error);
    }
  },
);

/**
 * @route   PUT /api/societies/:id/office-bearers
 * @desc    Replace all office bearers (bulk update)
 * @access  Admin or Own Office Bearer
 */
router.put(
  "/:id/office-bearers",
  societyAccess,
  adminOrPermission("members", "edit"),
  async (req, res, next) => {
    try {
      const society = await requireSociety(req, res);
      if (!society) return undefined;

      const { officeBearers } = req.body || {};
      if (officeBearers !== undefined && !Array.isArray(officeBearers)) {
        return res.status(400).json({
          success: false,
          message: "officeBearers must be a list",
        });
      }

      // Delete-all and insert-all are one transaction: a bad row leaves the old list intact.
      await prisma.$transaction(async (tx) => {
        await lockSociety(tx, society.id);
        await tx.officeBearer.deleteMany({ where: { societyId: society.id } });
        const rows = (officeBearers || []).map((ob, i) => ({
          ...officeBearerInput(ob, i),
          societyId: society.id,
        }));
        if (rows.length) await tx.officeBearer.createMany({ data: rows });
      });

      return res.json({
        success: true,
        data: await listOfficeBearers(society.id),
      });
    } catch (error) {
      return next(error);
    }
  },
);

/**
 * @route   PUT /api/societies/:id/members
 * @desc    Replace all members (bulk update)
 * @access  Admin or Own Office Bearer
 */
router.put(
  "/:id/members",
  societyAccess,
  adminOrPermission("members", "edit"),
  async (req, res, next) => {
    try {
      const society = await requireSociety(req, res);
      if (!society) return undefined;

      const { members } = req.body || {};
      if (members !== undefined && !Array.isArray(members)) {
        return res.status(400).json({
          success: false,
          message: "members must be a list",
        });
      }

      try {
        await prisma.$transaction(async (tx) => {
          await lockSociety(tx, society.id);
          await tx.societyMember.deleteMany({
            where: { societyId: society.id },
          });
          const rows = (members || []).map((m, i) => ({
            ...memberInput(m, i),
            societyId: society.id,
          }));
          if (rows.length) await tx.societyMember.createMany({ data: rows });
        });
      } catch (error) {
        if (error.code === "P2002") {
          return res.status(400).json({
            success: false,
            message: "Member with this IEEE ID already exists",
          });
        }
        throw error;
      }

      return res.json({
        success: true,
        data: await listMembers(society.id),
      });
    } catch (error) {
      return next(error);
    }
  },
);

/**
 * @route   POST /api/societies
 * @desc    Create a new society
 * @access  Admin Only
 */
router.post("/", adminOnly, async (req, res, next) => {
  try {
    const { name, description, type } = req.body || {};

    if (!name) {
      return res.status(400).json({
        success: false,
        message: "Name is required",
      });
    }
    if (typeof name !== "string") {
      return res.status(400).json({
        success: false,
        message: "Name must be text",
      });
    }
    const budget = parseMoney(
      req.body.budget === undefined ? 0 : req.body.budget || 0,
    );
    if (budget === null) {
      return res.status(400).json({
        success: false,
        message: "Valid budget amount required",
      });
    }

    // Generate unique shortName from name
    let base =
      (typeof req.body.shortName === "string" && req.body.shortName) ||
      name
        .split(" ")
        .map((word) => word[0])
        .join("")
        .toUpperCase();

    base = base.replace(/[^A-Z0-9]/g, "");
    if (!base) {
      base = "SOC";
    }

    // First free of base, base1, base2, ... The unique index decides a race: on a clash the
    // next candidate is tried.
    let society;
    for (let attempt = 0; attempt < 25 && !society; attempt += 1) {
      const taken = new Set(
        (
          await prisma.society.findMany({
            where: { shortName: { startsWith: base } },
            select: { shortName: true },
          })
        ).map((s) => s.shortName),
      );
      let candidate = base;
      for (let counter = 1; taken.has(candidate); counter += 1) {
        candidate = `${base}${counter}`;
      }
      try {
        society = await prisma.society.create({
          data: {
            name,
            description: description || "",
            shortName: candidate,
            type: type || "SOCIETY",
            budget,
            isActive: true,
          },
          include: SOCIETY_INCLUDE,
        });
      } catch (error) {
        if (error.code !== "P2002") throw error;
      }
    }
    if (!society) {
      return res.status(409).json({
        success: false,
        message: "Could not allocate a unique short name",
      });
    }

    return res.status(201).json({
      success: true,
      data: societyToApi(society),
    });
  } catch (error) {
    return next(error);
  }
});

/**
 * @route   PATCH /api/societies/:id/retire
 * @desc    Soft-retire a society (sets isActive = false, never deletes records)
 * @access  Admin Only
 */
router.patch("/:id/retire", adminOnly, (req, res, next) =>
  updateSociety(req, res, next, { isActive: false }),
);

/**
 * @route   PATCH /api/societies/:id/restore
 * @desc    Restore a retired society (sets isActive = true)
 * @access  Admin Only
 */
router.patch("/:id/restore", adminOnly, (req, res, next) =>
  updateSociety(req, res, next, { isActive: true }),
);

/**
 * @route   PATCH /api/societies/:id
 * @desc    Update society name/description/type (budget: administrators only)
 * @access  Society scope (admin, or a user of this society) AND the existing
 *          RBAC permission settings:edit, which the permission matrix grants to
 *          sb_branch_counselor, society_faculty_advisor, society_chair and
 *          sb_chair. Budget stays administrator-only (PATCH /:id/budget).
 */
router.patch(
  "/:id",
  societyAccess,
  requirePermission("settings", "edit"),
  async (req, res, next) => {
    const { name, description, type, budget } = req.body || {};
    const data = {};
    if (name !== undefined) data.name = name;
    if (description !== undefined) data.description = description;
    if (type !== undefined) data.type = type;
    // AUD-026: budget stays an administrator-only change, as on PATCH /:id/budget.
    // Everyone else's budget value is ignored here.
    if (budget !== undefined && req.user.isSuperAdmin) {
      const parsed = parseMoney(budget);
      if (parsed === null) {
        return res.status(400).json({
          success: false,
          message: "Valid budget amount required",
        });
      }
      data.budget = parsed;
    }
    return updateSociety(req, res, next, data);
  },
);

// ============== TERMS ==============

/**
 * What the caller may see of a society's terms (NEW-07 / AUD-035). The caller is already
 * known to be an administrator or a user of that society.
 *  - budgets: allocated budget and opening/closing balances need the existing finance:view
 *    permission, the one the finance routes use, held for this society (a society-scoped
 *    grant counts only for the society it is scoped to).
 *  - emails: chair and treasurer e-mail addresses are account data. The only established
 *    authorization for them is the administrator-only user directory (GET /users), so only
 *    administrators get them. No new permission is introduced.
 */
const termViewerFor = async (user, societyId) => {
  const resolved = await resolvePermissions(user.id);
  const scope = resolved.scope || {};
  const inFinanceScope =
    scope.type !== "society" ||
    (Boolean(scope.societyId) && scope.societyId === String(societyId));
  return {
    budgets:
      inFinanceScope &&
      isGrantingLevel(
        resolved.permissions && resolved.permissions["finance:view"],
      ),
    emails: Boolean(user.isSuperAdmin),
  };
};

const TERM_PEOPLE = (viewer) => ({
  select: viewer.emails
    ? { id: true, name: true, email: true }
    : { id: true, name: true },
});

/**
 * The term as the API has always shown it: the handover flags nested under
 * `handoverChecklist`, `society` as an id, chair/treasurer as the loaded person
 * (list) or their id (create/handover), money as numbers.
 */
const termToApi = (row, viewer) => {
  const {
    societyId,
    chairId,
    treasurerId,
    chair,
    treasurer,
    reportsSubmitted,
    balanceReconciled,
    assetsTransferred,
    handoverNotes,
    ...rest
  } = row;
  const out = {
    ...toApi(rest),
    society: societyId,
    chair: chair !== undefined ? chair : chairId,
    treasurer: treasurer !== undefined ? treasurer : treasurerId,
    handoverChecklist: {
      reportsSubmitted,
      balanceReconciled,
      assetsTransferred,
      notes: handoverNotes,
    },
  };
  if (!viewer.budgets) {
    for (const field of [
      "allocatedBudget",
      "openingBalance",
      "closingBalance",
    ]) {
      delete out[field];
    }
  }
  if (!viewer.emails) {
    for (const person of [out.chair, out.treasurer]) {
      if (person && typeof person === "object") delete person.email;
    }
  }
  return out;
};

/**
 * @route   GET /api/societies/:id/terms
 * @desc    Get all academic terms for a society
 * @access  Administrators and users of that society. Budget fields additionally need
 *          finance:view; chair/treasurer e-mails are administrator-only.
 */
router.get("/:id/terms", async (req, res, next) => {
  try {
    if (!isValidId(req.params.id)) return invalidId(res);
    // Same scope rule as the member roster: own society or administrator, fail closed.
    if (!canSeeSocietyPii(req.user, req.params.id)) {
      return res.status(403).json({
        success: false,
        message: "Access restricted to your own society",
      });
    }

    const viewer = await termViewerFor(req.user, req.params.id);
    const people = TERM_PEOPLE(viewer);
    const terms = await prisma.societyTerm.findMany({
      where: { societyId: req.params.id },
      include: { chair: people, treasurer: people },
      orderBy: { academicYear: "desc" },
    });

    return res.json({
      success: true,
      data: terms.map((term) => termToApi(term, viewer)),
    });
  } catch (error) {
    return next(error);
  }
});

/**
 * @route   POST /api/societies/:id/terms
 * @desc    Create/Open a new academic term for a society
 * @access  Admin only
 */
router.post("/:id/terms", adminOnly, async (req, res, next) => {
  try {
    const {
      academicYear,
      allocatedBudget,
      openingBalance,
      chairId,
      treasurerId,
    } = req.body || {};

    // D-21: a term belongs to an existing society.
    if (!isValidId(req.params.id)) return invalidId(res);
    const society = await prisma.society.findUnique({
      where: { id: req.params.id },
      select: { id: true },
    });
    if (!society) {
      return res
        .status(404)
        .json({ success: false, message: "Society not found" });
    }

    const allocated = parseMoney(allocatedBudget || 0);
    const opening = parseMoney(openingBalance || 0, { allowNegative: true });
    if (allocated === null || opening === null) {
      return res.status(400).json({
        success: false,
        message: "Valid budget amounts required",
      });
    }
    for (const person of [chairId, treasurerId]) {
      if (person && !isValidId(person)) return invalidId(res);
    }

    // The unique (society, academicYear) index makes two concurrent creations safe; the term
    // and its audit row are one transaction.
    const term = await prisma.$transaction(async (tx) => {
      const created = await tx.societyTerm.create({
        data: {
          societyId: society.id,
          academicYear,
          allocatedBudget: allocated,
          openingBalance: opening,
          chairId: chairId || null,
          treasurerId: treasurerId || null,
          status: "OPEN",
        },
      });
      await tx.auditLog.create({
        data: {
          userId: req.user.id,
          action: "CREATE_SOCIETY_TERM",
          module: "societies",
          details: {
            societyId: society.id,
            academicYear,
            termId: created.id,
          },
        },
      });
      return created;
    });

    // The creator is an administrator: everything is visible.
    return res.status(201).json({
      success: true,
      data: termToApi(term, { budgets: true, emails: true }),
    });
  } catch (error) {
    return next(error);
  }
});

/**
 * D-23: administrators pass; everyone else needs the existing RBAC permission. Used after the
 * society-scope guard, which has already limited a non-administrator to their own society.
 */
function adminOrPermission(module, action) {
  const permission = requirePermission(module, action);
  return (req, res, next) =>
    req.user && req.user.isSuperAdmin ? next() : permission(req, res, next);
}

/**
 * @route   PATCH /api/societies/:id/terms/:termId/handover
 * @desc    Update term handover checklist and status
 * @access  Society scope (admin, or a user of this society) AND, for non-administrators, the
 *          existing RBAC permission settings:edit - the same rule as PATCH /societies/:id.
 *          The term is looked up within the society in the URL, so a term id cannot cross
 *          societies.
 */
router.patch(
  "/:id/terms/:termId/handover",
  societyAccess,
  adminOrPermission("settings", "edit"),
  async (req, res, next) => {
    try {
      const {
        reportsSubmitted,
        balanceReconciled,
        assetsTransferred,
        notes,
        status,
      } = req.body || {};

      if (!isValidId(req.params.id) || !isValidId(req.params.termId)) {
        return invalidId(res);
      }
      const existing = await prisma.societyTerm.findFirst({
        where: { id: req.params.termId, societyId: req.params.id },
        select: { id: true },
      });
      if (!existing) {
        return res
          .status(404)
          .json({ success: false, message: "Term not found" });
      }

      const data = {};
      if (reportsSubmitted !== undefined)
        data.reportsSubmitted = reportsSubmitted;
      if (balanceReconciled !== undefined)
        data.balanceReconciled = balanceReconciled;
      if (assetsTransferred !== undefined)
        data.assetsTransferred = assetsTransferred;
      if (notes !== undefined) data.handoverNotes = notes;
      if (status !== undefined) data.status = status;

      // The change and its audit row are one transaction.
      const term = await prisma.$transaction(async (tx) => {
        const updated = await tx.societyTerm.update({
          where: { id: existing.id },
          data,
        });
        await tx.auditLog.create({
          data: {
            userId: req.user.id,
            action: "UPDATE_TERM_HANDOVER",
            module: "societies",
            details: {
              societyId: req.params.id,
              termId: updated.id,
              status: updated.status,
            },
          },
        });
        return updated;
      });

      const viewer = await termViewerFor(req.user, req.params.id);
      return res.json({
        success: true,
        data: termToApi(term, viewer),
      });
    } catch (error) {
      return next(error);
    }
  },
);

module.exports = router;
