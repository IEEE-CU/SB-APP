"use strict";

const bcrypt = require("bcryptjs");
const { prisma } = require("../config/prisma");

// Same bcrypt cost the earlier save hook used.
const BCRYPT_ROUNDS = 12;

const hashPassword = (plain) => bcrypt.hash(plain, BCRYPT_ROUNDS);

const verifyPassword = (plain, hash) => bcrypt.compare(plain, hash);

/**
 * Creates an account. The email is stored lowercase (the database also checks
 * this), the password is hashed here, and a new account has no earlier
 * sessions to revoke, so passwordChangedAt stays null.
 */
async function createUser(
  { name, email, password, societyId = null, avatarUrl = "" },
  db = prisma,
) {
  return db.user.create({
    data: {
      name,
      email: String(email).trim().toLowerCase(),
      password: await hashPassword(password),
      societyId,
      avatarUrl,
    },
  });
}

/**
 * Sets a new password and stamps passwordChangedAt in ONE statement, so there
 * is never a moment where the new hash is live but old tokens are still
 * accepted (or the reverse). Tokens issued at or before the stamp are refused
 * (utils/authTokens.js). `mustChange` (administrator resets) forces the user to pick their
 * own password before anything else. Returns the updated user.
 */
async function setPassword(
  userId,
  newPassword,
  db = prisma,
  { mustChange = false, ifPasswordIs } = {},
) {
  const data = {
    password: await hashPassword(newPassword),
    passwordChangedAt: new Date(),
    passwordMustChange: mustChange,
  };
  if (typeof ifPasswordIs !== "string") {
    return db.user.update({ where: { id: userId }, data });
  }
  // Conditional write: only if the stored hash is still the one the caller verified, so a
  // concurrent administrator reset is never overwritten. Returns null when it changed.
  // The write and the read-back share one transaction: a failed read rolls the password back,
  // and a concurrent reset waits for the commit so the read can never return its row.
  const run = async (tx) => {
    const { count } = await tx.user.updateMany({
      where: { id: userId, password: ifPasswordIs },
      data,
    });
    return count === 1 ? tx.user.findUnique({ where: { id: userId } }) : null;
  };
  return typeof db.$transaction === "function" ? db.$transaction(run) : run(db);
}

module.exports = {
  BCRYPT_ROUNDS,
  hashPassword,
  verifyPassword,
  createUser,
  setPassword,
};
