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
  { mustChange = false } = {},
) {
  return db.user.update({
    where: { id: userId },
    data: {
      password: await hashPassword(newPassword),
      passwordChangedAt: new Date(),
      passwordMustChange: mustChange,
    },
  });
}

module.exports = {
  BCRYPT_ROUNDS,
  hashPassword,
  verifyPassword,
  createUser,
  setPassword,
};
