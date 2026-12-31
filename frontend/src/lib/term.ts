/*
 * An academic year, named after the year it starts in: 1 June to 31 May.
 * The server applies the same rule (backend/src/utils/term.js): change both together.
 */
export const termLabel = (year: number) =>
  `${year}–${String((year + 1) % 100).padStart(2, "0")}`;

/** Whether a stored date (ISO text) falls in the term. */
export const inTerm = (date: string, year: number) =>
  date >= `${year}-06-01` && date < `${year + 1}-06-01`;

/** The starting year in an address, or null. */
export const parseTerm = (value: string | null) =>
  value && /^(19|20|21)\d\d$/.test(value) ? Number(value) : null;
