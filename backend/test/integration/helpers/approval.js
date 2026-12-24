"use strict";

const APPROVE = /^\/(transactions|reports|project-reports)\/([^/]+)\/approve$/;

/**
 * Approving money or a report needs the `updatedAt` of the entry that was read. For a test's approval
 * with no body, reads it first; `read(route)` answers with the parsed response body.
 */
async function withVersion(method, route, body, read) {
  const match = APPROVE.exec(route);
  if (!["PATCH", "POST"].includes(method) || body !== undefined || !match)
    return body;
  const seen = (await read(`/${match[1]}/${match[2]}`))?.data?.updatedAt;
  return seen ? { updatedAt: seen } : body;
}

module.exports = { withVersion };
