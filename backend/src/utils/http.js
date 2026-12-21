"use strict";

// Small shared answers and checks for the society-scoped CRUD routes.

const { parseLimit } = require("./pagination");

const invalidId = (res) =>
  res.status(400).json({ success: false, message: "Invalid ID format." });

const notFound = (res, message) =>
  res.status(404).json({ success: false, message });

const outOfOwnSociety = (res) =>
  res.status(403).json({
    success: false,
    message: "Access restricted to your own society",
  });

/** True when a non-administrator's own society is `societyId` (never true for no society). */
const ownsSociety = (user, societyId) =>
  Boolean(user.societyId) &&
  Boolean(societyId) &&
  String(user.societyId) === String(societyId);

/** { skip, take, page, limit } from the usual ?page and ?limit query values. */
function pagination(query) {
  const limit = parseLimit(query.limit === undefined ? 100 : query.limit);
  const page = Math.max(parseInt(query.page, 10) || 1, 1);
  return { page, limit, skip: (page - 1) * limit, take: limit };
}

const pageMeta = ({ page, limit }, totalItems) => ({
  page,
  limit,
  totalItems,
  totalPages: Math.ceil(totalItems / limit) || 1,
});

module.exports = {
  invalidId,
  notFound,
  outOfOwnSociety,
  ownsSociety,
  pagination,
  pageMeta,
};
