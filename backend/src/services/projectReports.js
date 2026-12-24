"use strict";

const { toApi } = require("../db/serialize");

const REPORT_INCLUDE = {
  society: { select: { id: true, name: true, shortName: true } },
  project: { select: { id: true, title: true, category: true } },
  images: { orderBy: { position: "asc" }, select: { url: true } },
};

/** A report row (with REPORT_INCLUDE) as the API has always returned it. */
function reportToApi(row) {
  const {
    society,
    project,
    images,
    societyId,
    projectId,
    createdById,
    approvedById,
    ...rest
  } = row;
  if (rest.editedByIds && !rest.editedByIds.length) delete rest.editedByIds;
  return {
    ...toApi(rest),
    // The old API returned the description under both names.
    content: rest.description,
    societyId: society || societyId,
    projectId: project || projectId || null,
    images: (images || []).map((image) => image.url),
    createdBy: createdById,
    approvedBy: approvedById,
  };
}

module.exports = { REPORT_INCLUDE, reportToApi };
