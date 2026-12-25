const express = require("express");
const { cleanRichText } = require("../utils/richText");

const router = express.Router({ mergeParams: true });
const { authenticate } = require("../middleware/auth");
const {
  requirePermission,
  attachScope,
  isSocietyInScope,
} = require("../middleware/rbac");
const { prisma } = require("../config/prisma");
const { isValidId } = require("../db/ids");
const { ValidationError } = require("../db/validation");

// AUD-032: Note.isPublic controls who may READ a note; it never widens what a caller may
// edit or delete (community_hub permissions and society scope still apply).
//   - public (isPublic true): every caller who passes the community_hub:view and
//     society-scope checks;
//   - private (isPublic false): its creator (the server-assigned authorId) and
//     administrators.
// A note the caller may not see is a 404, identical to one that does not exist.
// (isPublic is NOT NULL in Postgres, so the old "missing or null" legacy states cannot exist.)
const isAdmin = (user) => Boolean(user.isSuperAdmin);
const isAuthor = (user, note) => note.authorId === user.id;

function visibilityFilter(user) {
  if (isAdmin(user)) return {};
  return { OR: [{ isPublic: true }, { authorId: user.id }] };
}

const AUTHOR = { select: { id: true, name: true, email: true } };

/** A note row in the API shape: the author nested under authorId, as it always was. */
const noteToApi = (row) => {
  const { author, ...rest } = row;
  return { ...rest, authorId: author || row.authorId };
};

const isBoolean = (value) => typeof value === "boolean";
const invalidIsPublic = (res) =>
  res
    .status(400)
    .json({ success: false, message: "isPublic must be true or false" });
const notFound = (res) =>
  res.status(404).json({ success: false, message: "Note not found" });
const invalidId = (res) =>
  res.status(400).json({ success: false, message: "Invalid ID format." });
const outOfScope = (res, what = "society") =>
  res.status(403).json({
    success: false,
    message: `Access denied. You do not have access to this ${what}.`,
  });

// Text fields must be strings: an object would be read by Prisma as a write operator.
const checkText = (body) => {
  const errors = [];
  for (const f of ["title", "content"]) {
    if (body[f] !== undefined && typeof body[f] !== "string")
      errors.push(`${f} must be a string`);
  }
  if (typeof body.title === "string" && !body.title.trim())
    errors.push("title must not be blank");
  if (errors.length) throw new ValidationError(errors);
};

/** The note with this id in the URL's society, only if the caller may see it. */
const findVisible = (req, withAuthor) => {
  const { noteId, societyId } = req.params;
  if (!isValidId(noteId) || !isValidId(societyId)) return null;
  return prisma.note.findFirst({
    where: {
      AND: [
        { id: noteId.toLowerCase(), societyId: societyId.toLowerCase() },
        visibilityFilter(req.user),
      ],
    },
    ...(withAuthor ? { include: { author: AUTHOR } } : {}),
  });
};

// GET /api/v1/societies/:societyId/notes
router.get(
  "/",
  authenticate,
  requirePermission("community_hub", "view"),
  attachScope("societyId"),
  async (req, res, next) => {
    try {
      const { societyId } = req.params;
      if (!isSocietyInScope(req, societyId)) return outOfScope(res);
      if (!isValidId(societyId)) return invalidId(res);

      const { channelId } = req.query;
      const and = [
        { societyId: societyId.toLowerCase() },
        visibilityFilter(req.user),
      ];
      if (channelId) {
        if (typeof channelId !== "string" || !isValidId(channelId))
          return invalidId(res);
        and.push({ channelId: channelId.toLowerCase() });
      }

      const notes = await prisma.note.findMany({
        where: { AND: and },
        include: { author: AUTHOR },
        orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
      });

      res.json({
        success: true,
        count: notes.length,
        data: notes.map(noteToApi),
      });
    } catch (err) {
      next(err);
    }
  },
);

// POST /api/v1/societies/:societyId/notes
router.post(
  "/",
  authenticate,
  requirePermission("community_hub", "create"),
  attachScope("societyId"),
  async (req, res, next) => {
    try {
      const { societyId } = req.params;
      if (!isSocietyInScope(req, societyId)) return outOfScope(res);
      if (!isValidId(societyId)) return invalidId(res);

      const body = req.body && typeof req.body === "object" ? req.body : {};
      const { title, content, channelId, isPublic } = body;
      if (isPublic !== undefined && !isBoolean(isPublic))
        return invalidIsPublic(res);
      checkText(body);
      if (channelId && (typeof channelId !== "string" || !isValidId(channelId)))
        return invalidId(res);

      const data = {
        societyId: societyId.toLowerCase(),
        channelId: channelId ? channelId.toLowerCase() : null,
        authorId: req.user.id,
        isPublic: isPublic !== undefined ? isPublic : true,
      };
      // Omitted fields take the column defaults ("Untitled Note", "").
      if (title !== undefined) data.title = title;
      if (content !== undefined) data.content = cleanRichText(content);

      let note;
      try {
        note = await prisma.note.create({
          data,
          include: { author: AUTHOR },
        });
      } catch (err) {
        // The society or channel does not exist.
        if (err.code === "P2003")
          return res
            .status(404)
            .json({ success: false, message: "Society or channel not found" });
        throw err;
      }

      res.status(201).json({ success: true, data: noteToApi(note) });
    } catch (err) {
      next(err);
    }
  },
);

// GET /api/v1/societies/:societyId/notes/:noteId
router.get(
  "/:noteId",
  authenticate,
  requirePermission("community_hub", "view"),
  attachScope("societyId"),
  async (req, res, next) => {
    try {
      if (!isValidId(req.params.noteId) || !isValidId(req.params.societyId))
        return invalidId(res);
      const note = await findVisible(req, true);
      if (!note) return notFound(res);
      if (!isSocietyInScope(req, note.societyId))
        return outOfScope(res, "note");
      res.json({ success: true, data: noteToApi(note) });
    } catch (err) {
      next(err);
    }
  },
);

// PUT /api/v1/societies/:societyId/notes/:noteId
router.put(
  "/:noteId",
  authenticate,
  requirePermission("community_hub", "edit"),
  attachScope("societyId"),
  async (req, res, next) => {
    try {
      const body = req.body && typeof req.body === "object" ? req.body : {};
      const { title, content, isPublic } = body;
      if (isPublic !== undefined && !isBoolean(isPublic))
        return invalidIsPublic(res);
      checkText(body);
      if (!isValidId(req.params.noteId) || !isValidId(req.params.societyId))
        return invalidId(res);
      const note = await findVisible(req);
      if (!note) return notFound(res);
      if (!isSocietyInScope(req, note.societyId))
        return outOfScope(res, "note");
      // Only the creator or an administrator may change who can see a note.
      if (
        isPublic !== undefined &&
        isPublic !== note.isPublic &&
        !isAdmin(req.user) &&
        !isAuthor(req.user, note)
      ) {
        return res.status(403).json({
          success: false,
          message: "Only the note's author can change its visibility.",
        });
      }

      const data = {};
      if (title !== undefined) data.title = title;
      if (content !== undefined) data.content = cleanRichText(content);
      // Unchanged visibility is left out so a stale request cannot undo the author's change.
      if (isPublic !== undefined && isPublic !== note.isPublic)
        data.isPublic = isPublic;

      const updated = await prisma.note.update({
        where: { id: note.id },
        data,
        include: { author: AUTHOR },
      });
      res.json({ success: true, data: noteToApi(updated) });
    } catch (err) {
      next(err);
    }
  },
);

// DELETE /api/v1/societies/:societyId/notes/:noteId
router.delete(
  "/:noteId",
  authenticate,
  requirePermission("community_hub", "delete"),
  attachScope("societyId"),
  async (req, res, next) => {
    try {
      if (!isValidId(req.params.noteId) || !isValidId(req.params.societyId))
        return invalidId(res);
      const note = await findVisible(req);
      if (!note) return notFound(res);
      if (!isSocietyInScope(req, note.societyId))
        return outOfScope(res, "note");

      await prisma.note.deleteMany({ where: { id: note.id } });
      res.json({ success: true, message: "Note deleted successfully" });
    } catch (err) {
      next(err);
    }
  },
);

module.exports = router;
