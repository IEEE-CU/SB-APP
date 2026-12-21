"use strict";

/**
 * Unit-test seam for code that reads Channel, Conversation and User through
 * Prisma. Tests assign `Channel.findById = async (id) => ({ _id, societyId })`
 * exactly as they did against the old models; the fake Prisma client installed
 * here (in require.cache, so it must be loaded before the code under test)
 * forwards `findUnique` to those functions and maps `_id` to `id`.
 * No database is involved.
 */

const prismaPath = require.resolve("../../../src/config/prisma");
const real = require(prismaPath);

const Channel = { findById: async () => null };
const Conversation = { findById: async () => null };
const User = { findById: async () => null };

const withId = (doc) =>
  doc && typeof doc === "object" ? { id: doc.id ?? doc._id, ...doc } : doc;

async function settle(result) {
  // A User stub may return a query-like chain (select().lean()); others return a promise.
  const value =
    result && typeof result.lean === "function"
      ? await result.select().lean()
      : await result;
  return withId(value);
}

require.cache[prismaPath].exports = {
  ...real,
  prisma: {
    channel: { findUnique: ({ where }) => settle(Channel.findById(where.id)) },
    conversation: {
      findUnique: ({ where }) => settle(Conversation.findById(where.id)),
    },
    user: { findUnique: ({ where }) => settle(User.findById(where.id)) },
  },
};

module.exports = { Channel, Conversation, User };
