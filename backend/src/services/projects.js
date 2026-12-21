"use strict";

const { toApi } = require("../db/serialize");

const PROJECT_INCLUDE = {
  society: { select: { id: true, name: true, shortName: true } },
};

/** A project row (with PROJECT_INCLUDE) as the API has always returned it. */
function projectToApi(row) {
  const { society, societyId, ...rest } = row;
  return { ...toApi(rest), societyId: society || societyId };
}

module.exports = { PROJECT_INCLUDE, projectToApi };
