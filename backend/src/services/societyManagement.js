"use strict";

const { prisma } = require("../config/prisma");
const { isValidId } = require("../db/ids");
const { lockSociety } = require("../db/locks");
const { parseMoney } = require("../db/money");
const { toApi } = require("../db/serialize");
const { isGrantingLevel } = require("../middleware/rbac");
const { parseLimit } = require("../utils/pagination");
const { canSeeSociety } = require("../utils/societyScope");
const { resolvePermissions } = require("./resolvePermissions");
const {
  CHILD_ORDER,
  SOCIETY_INCLUDE,
  childToApi,
  societyToApi,
  balanceFrom,
  approvedTotals,
  calculateBalance,
} = require("./societies");
const { ServiceError, invalidId } = require("./serviceError");

/*
 * Society rules: listing and detail with PII/budget redaction, the shared
 * update helper, office-bearer and member rosters, creation and terms. The
 * route only checks permissions and shapes the HTTP answer. `user` is the
 * authenticated request user (req.user).
 */

const societyNotFound = () => new ServiceError(404, "Society not found");
const duplicateMember = () =>
  new ServiceError(400, "Member with this IEEE ID already exists");
const restrictedToOwn = () =>
  new ServiceError(403, "Access restricted to your own society");

const bodyOf = (body) => (body && typeof body === "object" ? body : {});

/** The society with its office bearers and members, or null (also for a malformed id). */
const loadSociety = (id) =>
  isValidId(id)
    ? prisma.society.findUnique({ where: { id }, include: SOCIETY_INCLUDE })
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

// ============== LIST / DETAIL / UPDATE ==============

async function listSocieties(user, query) {
  const { limit = 100, page = 1 } = query;

  const parsedLimit = parseLimit(limit);
  const parsedPage = Math.max(parseInt(page, 10) || 1, 1);
  const skip = (parsedPage - 1) * parsedLimit;

  const includeInactive =
    query.includeInactive === "true" && user && user.isSuperAdmin;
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

  const data = await Promise.all(
    rows.map(async (row) => {
      const society = societyToApi(row);
      const redacted = redactSociety(society, user);
      // Money is shown only to those who may see this society.
      if (await canSeeSociety(user, row.id)) {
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

  return {
    data,
    meta: {
      page: parsedPage,
      limit: parsedLimit,
      totalItems,
      totalPages: Math.ceil(totalItems / parsedLimit) || 1,
    },
  };
}

async function getSociety(user, id) {
  if (!isValidId(id)) throw invalidId();
  const row = await loadSociety(id);
  if (!row) throw societyNotFound();

  const data = { ...redactSociety(societyToApi(row), user) };
  if (await canSeeSociety(user, row.id)) {
    data.balance = await calculateBalance(row.id, row.budget);
  } else {
    delete data.budget;
  }
  return data;
}

/** Updates a society and returns it in API shape (404 when it does not exist). */
async function updateSociety(id, data) {
  if (!isValidId(id)) throw invalidId();
  const exists = await prisma.society.findUnique({
    where: { id },
    select: { id: true },
  });
  if (!exists) throw societyNotFound();

  try {
    const row = await prisma.society.update({
      where: { id },
      data,
      include: SOCIETY_INCLUDE,
    });
    return societyToApi(row);
  } catch (error) {
    if (error.code === "P2025") throw societyNotFound();
    throw error;
  }
}

const requireBudget = (value) => {
  const budget = parseMoney(value);
  if (budget === null) {
    throw new ServiceError(400, "Valid budget amount required");
  }
  return budget;
};

const updateBudget = (id, body) =>
  // The amount is checked before the society is looked up, as it always was.
  updateSociety(id, { budget: requireBudget(bodyOf(body).budget) });

const updateLogo = (id, body) =>
  updateSociety(id, { logoUrl: bodyOf(body).logoUrl });

const updateSignature = (id, body) =>
  updateSociety(id, { advisorSignatureUrl: bodyOf(body).advisorSignatureUrl });

const retireSociety = (id) => updateSociety(id, { isActive: false });
const restoreSociety = (id) => updateSociety(id, { isActive: true });

/** PATCH /:id: name/description/type for anyone allowed; budget for administrators only. */
function patchSociety(user, id, body) {
  const { name, description, type, budget } = bodyOf(body);
  const data = {};
  if (name !== undefined) data.name = name;
  if (description !== undefined) data.description = description;
  if (type !== undefined) data.type = type;
  // AUD-026: budget stays an administrator-only change, as on PATCH /:id/budget.
  // Everyone else's budget value is ignored here.
  if (budget !== undefined && user.isSuperAdmin) {
    data.budget = requireBudget(budget);
  }
  return updateSociety(id, data);
}

// ============== OFFICE BEARERS / MEMBERS ==============

const OB_FIELDS = ["name", "position", "email", "phone", "termYear"];
const MEMBER_FIELDS = ["ieeeId", "name", "email", "contactNumber", "grade"];
const MAX_TEXT = 200;
// these two may be left empty; every other field needs a value
const OPTIONAL_TEXT = new Set(["phone", "contactNumber"]);

/**
 * The known fields of `src`, each checked: text is a string of sensible length and
 * termYear a whole year, so a request body can put nothing else into the database.
 */
const pickFields = (src, fields) => {
  const out = {};
  for (const field of fields) {
    const value = src?.[field];
    if (value === undefined) continue;
    if (field === "termYear") {
      const year = Number(value);
      if (!Number.isInteger(year) || year < 1900 || year > 2200)
        throw new ServiceError(400, "termYear must be a year");
      out[field] = year;
      continue;
    }
    const empty = typeof value === "string" && !value.trim();
    if (typeof value !== "string" || value.length > MAX_TEXT)
      throw new ServiceError(
        400,
        `${field} must be text of at most ${MAX_TEXT} characters`,
      );
    if (empty && !OPTIONAL_TEXT.has(field))
      throw new ServiceError(400, `${field} is required`);
    out[field] = value.trim();
  }
  return out;
};

const requireFields = (out, fields) => {
  const missing = fields.find((f) => !out[f]);
  if (missing) throw new ServiceError(400, `${missing} is required`);
  return out;
};

/** Office bearer input reduced to its known fields (a body can never inject an id). */
const officeBearerInput = (src, index) => {
  const out = requireFields(pickFields(src, OB_FIELDS), [
    "name",
    "position",
    "email",
  ]);
  out.phone = out.phone || "";
  out.termYear = out.termYear || new Date().getFullYear();
  out.sortOrder = index;
  return out;
};

const memberInput = (src, index) => {
  const out = requireFields(pickFields(src, MEMBER_FIELDS), [
    "ieeeId",
    "name",
    "email",
    "grade",
  ]);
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

/** The society's id and name when it exists; 400 for a malformed id, 404 otherwise. */
async function requireSociety(id) {
  if (!isValidId(id)) throw invalidId();
  const society = await prisma.society.findUnique({
    where: { id },
    select: { id: true, name: true },
  });
  if (!society) throw societyNotFound();
  return society;
}

async function getOfficeBearers(user, societyId) {
  const society = await requireSociety(societyId);
  // Names, positions and emails are visible to all authenticated users;
  // phone numbers only to the society's own users and administrators.
  const officeBearers = await listOfficeBearers(society.id);
  return canSeeSocietyPii(user, society.id)
    ? officeBearers
    : withoutPhones(officeBearers);
}

async function addOfficeBearer(societyId, body) {
  const society = await requireSociety(societyId);
  await prisma.officeBearer.create({
    data: {
      ...officeBearerInput(
        body,
        await nextSortOrder("officeBearer", society.id),
      ),
      societyId: society.id,
    },
  });
  return listOfficeBearers(society.id);
}

async function updateOfficeBearer(societyId, obId, body) {
  const society = await requireSociety(societyId);
  const existing = isValidId(obId)
    ? await prisma.officeBearer.findFirst({
        where: { id: obId, societyId: society.id },
        select: { id: true },
      })
    : null;
  if (!existing) throw new ServiceError(404, "Office bearer not found");

  // Only known, checked fields, so a caller can't inject unexpected keys (e.g. id).
  const data = pickFields(body, OB_FIELDS);
  const ob = await prisma.officeBearer.update({
    where: { id: existing.id },
    data,
  });
  return childToApi(ob);
}

async function removeOfficeBearer(societyId, obId) {
  const society = await requireSociety(societyId);
  if (isValidId(obId)) {
    await prisma.officeBearer.deleteMany({
      where: { id: obId, societyId: society.id },
    });
  }
}

async function replaceOfficeBearers(societyId, body) {
  const society = await requireSociety(societyId);
  const { officeBearers } = bodyOf(body);
  if (officeBearers !== undefined && !Array.isArray(officeBearers)) {
    throw new ServiceError(400, "officeBearers must be a list");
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
  return listOfficeBearers(society.id);
}

async function getMembers(user, societyId) {
  const society = await requireSociety(societyId);
  // Member rosters are restricted to the society's own users and administrators.
  if (!canSeeSocietyPii(user, society.id)) throw restrictedToOwn();
  return listMembers(society.id);
}

async function addMember(societyId, body) {
  const society = await requireSociety(societyId);
  try {
    await prisma.societyMember.create({
      data: {
        ...memberInput(body, await nextSortOrder("societyMember", society.id)),
        societyId: society.id,
      },
    });
  } catch (error) {
    // The unique (society, ieeeId) index is what makes this safe under concurrency.
    if (error.code === "P2002") throw duplicateMember();
    throw error;
  }
  return listMembers(society.id);
}

async function removeMember(societyId, memberId) {
  const society = await requireSociety(societyId);
  if (isValidId(memberId)) {
    await prisma.societyMember.deleteMany({
      where: { id: memberId, societyId: society.id },
    });
  }
}

async function replaceMembers(societyId, body) {
  const society = await requireSociety(societyId);
  const { members } = bodyOf(body);
  if (members !== undefined && !Array.isArray(members)) {
    throw new ServiceError(400, "members must be a list");
  }

  try {
    await prisma.$transaction(async (tx) => {
      await lockSociety(tx, society.id);
      await tx.societyMember.deleteMany({ where: { societyId: society.id } });
      const rows = (members || []).map((m, i) => ({
        ...memberInput(m, i),
        societyId: society.id,
      }));
      if (rows.length) await tx.societyMember.createMany({ data: rows });
    });
  } catch (error) {
    if (error.code === "P2002") throw duplicateMember();
    throw error;
  }
  return listMembers(society.id);
}

// ============== CREATE ==============

async function createSociety(body) {
  const input = bodyOf(body);
  const { name, description, type } = input;

  if (!name) throw new ServiceError(400, "Name is required");
  if (typeof name !== "string")
    throw new ServiceError(400, "Name must be text");
  const budget = parseMoney(input.budget === undefined ? 0 : input.budget || 0);
  if (budget === null) {
    throw new ServiceError(400, "Valid budget amount required");
  }

  // Generate unique shortName from name
  let base =
    (typeof input.shortName === "string" && input.shortName) ||
    name
      .split(" ")
      .map((word) => word[0])
      .join("")
      .toUpperCase();

  base = base.replace(/[^A-Z0-9]/g, "");
  if (!base) base = "SOC";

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
    throw new ServiceError(409, "Could not allocate a unique short name");
  }
  return societyToApi(society);
}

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

async function listTerms(user, societyId) {
  if (!isValidId(societyId)) throw invalidId();
  // Same scope rule as the member roster: own society or administrator, fail closed.
  if (!canSeeSocietyPii(user, societyId)) throw restrictedToOwn();

  const viewer = await termViewerFor(user, societyId);
  const people = TERM_PEOPLE(viewer);
  const terms = await prisma.societyTerm.findMany({
    where: { societyId },
    include: { chair: people, treasurer: people },
    orderBy: { academicYear: "desc" },
  });
  return terms.map((term) => termToApi(term, viewer));
}

async function createTerm(user, societyId, body) {
  const {
    academicYear,
    allocatedBudget,
    openingBalance,
    chairId,
    treasurerId,
  } = bodyOf(body);

  // D-21: a term belongs to an existing society.
  const society = await requireSociety(societyId);

  const allocated = parseMoney(allocatedBudget || 0);
  const opening = parseMoney(openingBalance || 0, { allowNegative: true });
  if (allocated === null || opening === null) {
    throw new ServiceError(400, "Valid budget amounts required");
  }
  for (const person of [chairId, treasurerId]) {
    if (person && !isValidId(person)) throw invalidId();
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
        userId: user.id,
        action: "CREATE_SOCIETY_TERM",
        module: "societies",
        details: { societyId: society.id, academicYear, termId: created.id },
      },
    });
    return created;
  });

  // The creator is an administrator: everything is visible.
  return termToApi(term, { budgets: true, emails: true });
}

async function updateTermHandover(user, societyId, termId, body) {
  const {
    reportsSubmitted,
    balanceReconciled,
    assetsTransferred,
    notes,
    status,
  } = bodyOf(body);

  if (!isValidId(societyId) || !isValidId(termId)) throw invalidId();
  const existing = await prisma.societyTerm.findFirst({
    where: { id: termId, societyId },
    select: { id: true },
  });
  if (!existing) throw new ServiceError(404, "Term not found");

  const flags = [reportsSubmitted, balanceReconciled, assetsTransferred];
  if (flags.some((f) => f !== undefined && typeof f !== "boolean")) {
    throw new ServiceError(400, "Checklist items must be true or false");
  }
  if (notes !== undefined && typeof notes !== "string") {
    throw new ServiceError(400, "Notes must be text");
  }
  const STATUSES = ["OPEN", "TERM_CLOSING", "ARCHIVED_TERM"];
  if (status !== undefined && !STATUSES.includes(status)) {
    throw new ServiceError(400, "Invalid term status");
  }

  const data = {};
  if (reportsSubmitted !== undefined) data.reportsSubmitted = reportsSubmitted;
  if (balanceReconciled !== undefined) {
    data.balanceReconciled = balanceReconciled;
  }
  if (assetsTransferred !== undefined) {
    data.assetsTransferred = assetsTransferred;
  }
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
        userId: user.id,
        action: "UPDATE_TERM_HANDOVER",
        module: "societies",
        details: { societyId, termId: updated.id, status: updated.status },
      },
    });
    return updated;
  });

  const viewer = await termViewerFor(user, societyId);
  return termToApi(term, viewer);
}

module.exports = {
  listSocieties,
  getSociety,
  updateBudget,
  updateLogo,
  updateSignature,
  retireSociety,
  restoreSociety,
  patchSociety,
  getOfficeBearers,
  addOfficeBearer,
  updateOfficeBearer,
  removeOfficeBearer,
  replaceOfficeBearers,
  getMembers,
  addMember,
  removeMember,
  replaceMembers,
  createSociety,
  listTerms,
  createTerm,
  updateTermHandover,
};
