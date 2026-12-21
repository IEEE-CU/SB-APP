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

module.exports = { ANNOUNCEMENT_INCLUDE, announcementToApi };
