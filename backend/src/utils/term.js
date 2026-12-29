"use strict";

const { startOfToday } = require("./branchDay");

/*
 * The branch works by academic year. A term is named after the year it starts in and runs
 * from 1 June to 31 May. Terms carry no dates of their own, so this is the one place that says.
 */
const FIRST_MONTH = 6;

const firstDay = (year) => new Date(Date.UTC(year, FIRST_MONTH - 1, 1));

/** The starting year of the term `date` falls in. */
const termOf = (date) =>
  date.getUTCFullYear() - (date.getUTCMonth() + 1 < FIRST_MONTH ? 1 : 0);

const currentTerm = () => termOf(startOfToday());

/** Prisma date filter for one term. */
const termRange = (year) => ({ gte: firstDay(year), lt: firstDay(year + 1) });

/** The starting year in a query value such as "2026", or null when it is not one. */
const parseTerm = (value) =>
  typeof value === "string" && /^(19|20|21)\d\d$/.test(value)
    ? Number(value)
    : null;

module.exports = { termOf, currentTerm, termRange, parseTerm };
