const express = require("express");
const { prisma } = require("../config/prisma");
const { isValidId } = require("../db/ids");
const { toDate } = require("../db/coerce");
const { authenticate } = require("../middleware/auth");
const { requirePermission } = require("../middleware/rbac");
const { parseLimit } = require("../utils/pagination");
const { invalidId, notFound } = require("../utils/http");
const {
  ANNOUNCEMENT_INCLUDE,
  announcementToApi,
} = require("../services/announcements");
const {
  notify,
  deliver,
  announcementAudience,
  leadershipUnits,
} = require("../services/notifications");
const { cleanRichText } = require("../utils/richText");

const router = express.Router();

// All routes require authentication
router.use(authenticate);

/*
 * AUD-022: ownership is the server-assigned createdBy id, never the display name.
 * senderName is presentation only: a display name is not unique and any user can
 * change their own (PATCH /users/:id), so it can prove nothing. Administrators keep
 * their unrestricted access; everyone else may change only announcements they
 * created. An announcement with no createdBy (created before the field existed) has
 * no provable owner and is therefore administrator-only.
 */
const isAdmin = (user) => Boolean(user.isSuperAdmin);

const isOwner = (user, announcement) =>
  Boolean(announcement.createdById) && announcement.createdById === user.id;

/*
 * Who may READ an announcement - one rule, used by both the list and the detail so
 * they cannot drift apart. It is about the audience, not about who created the
 * announcement:
 *   - administrators see everything;
 *   - office bearers see ALL, LEADERSHIP, and SOCIETY announcements of their own
 *     society;
 *   - anything else (an announcement with no or an unknown audience, or another
 *     society's) is not visible to them.
 * It is a database filter, so incomplete legacy records are classified exactly as
 * the list classifies them. The only roles that exist are ADMIN and OFFICE_BEARER;
 * an unrecognized role matches nothing.
 *
 * A user with no society has no society to match, so the SOCIETY clause is left out
 * for them: they see ALL and LEADERSHIP only, never a SOCIETY announcement - in
 * particular not one whose societyId is null or missing. (A clause carrying
 * `societyId: undefined` would match exactly those records.)
 */
const visibilityFilter = (user) => {
  if (isAdmin(user)) return {};
  if (!user.hasActiveAppointment) return { id: { in: [] } };
  const clauses = [{ targetAudience: "ALL" }];
  if (!user.isUnitMember) clauses.push({ targetAudience: "LEADERSHIP" });
  if (user.societyId)
    clauses.push({ targetAudience: "SOCIETY", societyId: user.societyId });
  return { OR: clauses };
};

/*
 * D-A2: a non-administrator may announce only to their own society. Returns the
 * refusal message, or null when the audience is allowed. societyId is compared as
 * given, so a non-string value never equals the caller's society id.
 */
const nonAdminAudienceError = (user, targetAudience, societyId) => {
  if (targetAudience === "ALL")
    return "Only admins can send announcements to all members";
  if (targetAudience === "LEADERSHIP")
    return "Only admins can send announcements to leadership";
  if (!user.societyId || societyId !== user.societyId) {
    return "You can only send announcements to your own society";
  }
  return null;
};

const notOwner = (res, verb, announcement) =>
  res.status(403).json({
    success: false,
    message: announcement.createdById
      ? `You can only ${verb} your own announcements`
      : `This announcement has no recorded owner; only an administrator can ${verb} it`,
  });

/**
 * @route   GET /api/announcements
 * @desc    Get announcements filtered by user's access level
 * @access  All authenticated users (filtered)
 */
router.get("/", async (req, res, next) => {
  try {
    const { limit = 50 } = req.query;

    const announcements = await prisma.announcement.findMany({
      where: visibilityFilter(req.user),
      include: ANNOUNCEMENT_INCLUDE,
      orderBy: [{ date: "desc" }, { id: "desc" }],
      take: parseLimit(limit, 50),
    });

    res.json({
      success: true,
      count: announcements.length,
      data: announcements.map(announcementToApi),
    });
  } catch (error) {
    next(error);
  }
});

/**
 * @route   GET /api/announcements/:id
 * @desc    Get announcement by ID, if the caller may see it (same rule as the list)
 * @access  All authenticated users (filtered)
 */
router.get("/:id", async (req, res, next) => {
  try {
    // An announcement the caller may not see is indistinguishable from one that
    // does not exist (404), so knowing an id reveals nothing.
    if (!isValidId(req.params.id)) return invalidId(res);
    const announcement = await prisma.announcement.findFirst({
      where: { AND: [{ id: req.params.id }, visibilityFilter(req.user)] },
      include: ANNOUNCEMENT_INCLUDE,
    });

    if (!announcement) return notFound(res, "Announcement not found");

    res.json({
      success: true,
      data: announcementToApi(announcement),
    });
  } catch (error) {
    next(error);
  }
});

/**
 * @route   POST /api/announcements
 * @desc    Create new announcement
 * @access  Admin or Office Bearer
 */
router.post(
  "/",
  requirePermission("announcements", "create"),
  async (req, res, next) => {
    try {
      const { title, date, senderName, targetAudience, societyId } = req.body;
      const message = req.body.message || req.body.content;

      // Validate target audience
      if (!["ALL", "LEADERSHIP", "SOCIETY"].includes(targetAudience)) {
        return res.status(400).json({
          success: false,
          message: "Invalid target audience",
        });
      }

      // For SOCIETY-specific announcements, require societyId
      if (targetAudience === "SOCIETY" && !societyId) {
        return res.status(400).json({
          success: false,
          message: "Society ID is required for society-specific announcements",
        });
      }

      if (
        targetAudience === "SOCIETY" &&
        (typeof societyId !== "string" || !isValidId(societyId))
      ) {
        return invalidId(res);
      }

      // D-A2: administrators may choose ALL, SOCIETY or LEADERSHIP; everyone else may
      // announce only to their own society.
      if (!isAdmin(req.user)) {
        const denied = nonAdminAudienceError(
          req.user,
          targetAudience,
          societyId,
        );
        if (denied)
          return res.status(403).json({ success: false, message: denied });
      }

      // createdBy is always the authenticated caller. A custom sender name (for an
      // institutional post such as "Dean of Engineering") is for administrators
      // only; everyone else's announcements carry their own name.
      // The announcement and the notifications of its audience are saved together.
      const { created, notifications } = await prisma.$transaction(
        async (tx) => {
          const row = await tx.announcement.create({
            data: {
              title,
              message: cleanRichText(message),
              date: date ? toDate(date) : new Date(),
              senderName:
                isAdmin(req.user) && senderName ? senderName : req.user.name,
              createdById: req.user.id,
              targetAudience,
              societyId: targetAudience === "SOCIETY" ? societyId : null,
            },
            include: ANNOUNCEMENT_INCLUDE,
          });
          const units =
            targetAudience === "LEADERSHIP" ? await leadershipUnits(tx) : null;
          const sent = await notify(tx, {
            recipients: await announcementAudience(tx, row),
            actorId: req.user.id,
            type: "announcement",
            title: "New announcement",
            message: `${row.senderName}: ${row.title}`,
            link: `/announcements/${row.id}`,
            societyId: units ? (userId) => units.get(userId) : row.societyId,
          });
          return { created: row, notifications: sent };
        },
      );
      deliver(req.app.get("io"), notifications);

      res.status(201).json({
        success: true,
        data: announcementToApi(created),
      });
    } catch (error) {
      if (error.code === "P2003") return notFound(res, "Society not found");
      next(error);
    }
  },
);

/**
 * @route   DELETE /api/announcements/:id
 * @desc    Delete announcement
 * @access  announcements:delete AND (administrator, or the creator)
 */
router.delete(
  "/:id",
  requirePermission("announcements", "delete"),
  async (req, res, next) => {
    try {
      if (!isValidId(req.params.id)) return invalidId(res);
      const announcement = await prisma.announcement.findUnique({
        where: { id: req.params.id },
      });

      if (!announcement) return notFound(res, "Announcement not found");

      // Only an administrator or the creator can delete an announcement
      if (!isAdmin(req.user) && !isOwner(req.user, announcement)) {
        return notOwner(res, "delete", announcement);
      }

      await prisma.announcement.deleteMany({ where: { id: announcement.id } });

      res.json({
        success: true,
        message: "Announcement deleted",
      });
    } catch (error) {
      next(error);
    }
  },
);

/**
 * @route   PATCH /api/announcements/:id
 * @desc    Update announcement
 * @access  announcements:edit AND (administrator, or the creator)
 */
router.patch(
  "/:id",
  requirePermission("announcements", "edit"),
  async (req, res, next) => {
    try {
      if (!isValidId(req.params.id)) return invalidId(res);
      const { title, date, senderName, targetAudience, societyId } = req.body;
      const message = req.body.message || req.body.content;

      const announcement = await prisma.announcement.findUnique({
        where: { id: req.params.id },
      });

      if (!announcement) return notFound(res, "Announcement not found");

      // Only an administrator or the creator can update an announcement
      if (!isAdmin(req.user) && !isOwner(req.user, announcement)) {
        return notOwner(res, "update", announcement);
      }

      const previousAudience = announcement.targetAudience;
      const data = {};

      // Update fields if provided
      if (title !== undefined) data.title = title;
      if (message !== undefined) data.message = cleanRichText(message);
      if (date !== undefined) data.date = toDate(date);
      // The display name can be set by administrators only; it never changes ownership.
      if (senderName !== undefined && isAdmin(req.user)) {
        data.senderName = senderName;
      }
      let audience = announcement.targetAudience;
      let society = announcement.societyId;
      if (targetAudience !== undefined) {
        if (!["ALL", "LEADERSHIP", "SOCIETY"].includes(targetAudience)) {
          return res.status(400).json({
            success: false,
            message: "Invalid target audience",
          });
        }
        audience = targetAudience;
      }
      if (societyId !== undefined || targetAudience !== undefined) {
        // The society follows the (resulting) audience: only SOCIETY keeps one.
        if (audience !== "SOCIETY") {
          society = null;
        } else if (societyId !== undefined) {
          if (
            societyId !== null &&
            (typeof societyId !== "string" || !isValidId(societyId))
          ) {
            return invalidId(res);
          }
          society = societyId;
        }
        if (audience === "SOCIETY" && !society) {
          return res.status(400).json({
            success: false,
            message:
              "Society ID is required for society-specific announcements",
          });
        }
        // Audience and society are written together, even when only one changed in
        // this request, so an overlapping PATCH can never leave SOCIETY with no
        // society (or another audience with a stale one).
        data.targetAudience = audience;
        data.societyId = society;
      }

      // A non-administrator is held to the rules that apply when creating: no
      // announcement to everyone, and a society announcement only for their own
      // society. They are checked on the resulting values, so an edit cannot
      // retarget an announcement the creator could not have posted.
      if (!isAdmin(req.user)) {
        // D-A2 applies to the audience a non-administrator ends up with. One
        // exception keeps people able to edit their own posts: a legacy post that
        // already has audience LEADERSHIP (created before the policy) may have its
        // title/content edited while the audience stays LEADERSHIP. Changing the
        // audience TO LEADERSHIP (or ALL, or a foreign society) is always refused.
        const keepsLegacyLeadership =
          previousAudience === "LEADERSHIP" && audience === "LEADERSHIP";
        const denied = keepsLegacyLeadership
          ? null
          : nonAdminAudienceError(req.user, audience, society);
        if (denied)
          return res.status(403).json({ success: false, message: denied });
      }

      const updated = await prisma.announcement.update({
        where: { id: announcement.id },
        data,
        include: ANNOUNCEMENT_INCLUDE,
      });

      res.json({
        success: true,
        data: announcementToApi(updated),
      });
    } catch (error) {
      if (error.code === "P2003") return notFound(res, "Society not found");
      if (error.code === "P2025")
        return notFound(res, "Announcement not found");
      next(error);
    }
  },
);

module.exports = router;
