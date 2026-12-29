"use strict";

const { toApi } = require("../db/serialize");

const ANNOUNCEMENT_INCLUDE = {
  society: { select: { id: true, name: true, shortName: true } },
};

/** An announcement row (with ANNOUNCEMENT_INCLUDE) as the API has always returned it. */
function announcementToApi(row) {
  const { society, societyId, createdById, ...rest } = row;
  return {
    ...toApi(rest),
    // The old model exposed `content` as an alias of `message`.
    content: rest.message,
    societyId: society || societyId || null,
    // Announcements from before ownership was recorded have no owner: omit it.
    ...(createdById ? { createdBy: createdById } : {}),
  };
}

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
const announcementVisibility = (user) => {
  if (user.isSuperAdmin) return {};
  if (!user.hasActiveAppointment) return { id: { in: [] } };
  const clauses = [{ targetAudience: "ALL" }];
  if (!user.isUnitMember) clauses.push({ targetAudience: "LEADERSHIP" });
  if (user.societyId)
    clauses.push({ targetAudience: "SOCIETY", societyId: user.societyId });
  return { OR: clauses };
};

module.exports = {
  ANNOUNCEMENT_INCLUDE,
  announcementToApi,
  announcementVisibility,
};
