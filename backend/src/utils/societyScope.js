const { resolvePermissions } = require("../services/resolvePermissions");

// Matches no document: used for a signed-in user who belongs to no society.
const NO_SOCIETY = "000000000000000000000000";

/**
 * The one rule for who may see society-owned data.
 * Returns null when the user is unrestricted (super admin, or a branch-wide officer),
 * otherwise the id of the only society they may see.
 */
async function visibleSocietyId(user) {
  if (user.role === "ADMIN") return null;
  const { scope } = await resolvePermissions(user._id);
  if (scope.type === "global" || scope.type === "student_branch") return null;
  return String(user.societyId?._id || user.societyId || NO_SOCIETY);
}

/** Mongo filter for a list: the caller's scope always wins over a requested societyId. */
async function societyFilter(user, requested) {
  const own = await visibleSocietyId(user);
  if (own === null) {
    // Someone who sees everything still gets just the unit they picked.
    const unit = requested || user.selectedUnitId;
    return unit ? { societyId: unit } : {};
  }
  // Asking for another society yields nothing, not that society's records.
  return {
    societyId: requested && String(requested) !== own ? NO_SOCIETY : own,
  };
}

/** True when the caller may see a record owned by `societyId` (id or populated doc). */
async function canSeeSociety(user, societyId) {
  const own = await visibleSocietyId(user);
  return own === null || String(societyId?._id || societyId) === own;
}

module.exports = { visibleSocietyId, societyFilter, canSeeSociety };
