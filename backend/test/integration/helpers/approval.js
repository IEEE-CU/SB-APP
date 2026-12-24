"use strict";

const APPROVE = /^\/transactions\/([^/]+)\/approve$/;

/**
 * Approving needs the `updatedAt` of the entry that was read. For a test's approval
 * with no body, reads it first; `read(route)` answers with the parsed response body.
 */
async function withVersion(method, route, body, read) {
  const match = APPROVE.exec(route);
  if (method !== "PATCH" || body !== undefined || !match) return body;
  const seen = (await read(`/transactions/${match[1]}`))?.data?.updatedAt;
  return seen ? { updatedAt: seen } : body;
}

module.exports = { withVersion };
