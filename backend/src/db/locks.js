"use strict";

// Row locks for read-then-write sequences inside a transaction. Mongo let two
// concurrent requests interleave silently; here the second one waits on the
// lock until the first commits, then re-reads fresh state.

const { isValidId } = require("./ids");

function assertId(id) {
  if (!isValidId(id)) throw new TypeError("lock: not a valid id");
}

/** SELECT ... FOR UPDATE on one user row. Call as the first statement of a transaction. */
async function lockUser(tx, userId) {
  assertId(userId);
  await tx.$queryRaw`SELECT id FROM users WHERE id = ${userId}::uuid FOR UPDATE`;
}

/** SELECT ... FOR UPDATE on one event row (registration capacity checks). */
/** Several user rows, always in the same order, so crossed changes cannot deadlock. */
async function lockUsers(tx, userIds) {
  const ids = [...new Set(userIds.filter(Boolean).map(String))].sort();
  for (const id of ids) await lockUser(tx, id);
}

async function lockEvent(tx, eventId) {
  assertId(eventId);
  await tx.$queryRaw`SELECT id FROM events WHERE id = ${eventId}::uuid FOR UPDATE`;
}

/** SELECT ... FOR UPDATE on one society row (budget and ledger changes). */
async function lockSociety(tx, societyId) {
  assertId(societyId);
  await tx.$queryRaw`SELECT id FROM societies WHERE id = ${societyId}::uuid FOR UPDATE`;
}

/**
 * Like lockSociety, but lets rows that point at the society still be inserted (their
 * foreign-key check takes FOR KEY SHARE). For long transactions that also lock users, which
 * would otherwise deadlock with a user-first insert.
 */
async function lockSocietyNoKeyUpdate(tx, societyId) {
  assertId(societyId);
  await tx.$queryRaw`SELECT id FROM societies WHERE id = ${societyId}::uuid FOR NO KEY UPDATE`;
}

/** SELECT ... FOR UPDATE on one transaction (ledger) row. */
async function lockTransaction(tx, transactionId) {
  assertId(transactionId);
  await tx.$queryRaw`SELECT id FROM transactions WHERE id = ${transactionId}::uuid FOR UPDATE`;
}

/** SELECT ... FOR UPDATE on one channel row (serialises card ordering on a board). */
async function lockChannel(tx, channelId) {
  assertId(channelId);
  await tx.$queryRaw`SELECT id FROM channels WHERE id = ${channelId}::uuid FOR UPDATE`;
}

module.exports = {
  lockUser,
  lockUsers,
  lockEvent,
  lockSociety,
  lockSocietyNoKeyUpdate,
  lockTransaction,
  lockChannel,
};
