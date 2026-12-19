const mongoose = require("mongoose");
const Appointment = require("../models/Appointment");
const RolePermission = require("../models/RolePermission");

const Permission = require("../models/Permission");
const { TtlCache } = require("../utils/cache");
const requestContext = require("../utils/requestContext");
const { selectAppointment } = require("./appointments");
const { onInvalidate, publishInvalidate } = require("../utils/invalidationBus");

const CACHE_TTL_MS = 10000; // 10 seconds
const cache = new TtlCache(CACHE_TTL_MS);

/**
 * Maps access level strings to numerical priority for calculating the highest level.
 */
const ACCESS_LEVEL_PRIORITY = {
  full: 4,
  limited_own_scope: 3,
  approval: 2,
  none: 1,
};

/**
 * Resolves the effective permission set for a user.
 *
 * @param {string} userId - The user ID to resolve permissions for.
 * @param {boolean} bypassCache - If true, bypasses the in-memory cache.
 * @returns {Promise<Object>} The resolved permissions object.
 */
async function resolvePermissions(userId, bypassCache = false) {
  if (!userId) {
    return getGuestPermissions();
  }

  // The unit this request acts for, when it is the caller being resolved.
  const context = requestContext.current();
  const unitId = context?.userId === userId.toString() ? context.unitId : "";
  const cacheKey = `${userId}|${unitId}`;
  // An invalidation that lands while this read is in flight must not be undone
  // by this read writing its (older) result into the cache afterwards.
  const generation = invalidations;
  if (!bypassCache) {
    const cached = cache.get(cacheKey);
    if (cached) {
      return cached;
    }
  }

  // 1. Look up user's active appointment
  const { chosen } = await selectAppointment(userId, unitId);

  if (!chosen || !chosen.role) {
    const guestPerms = getGuestPermissions();
    setCache(cacheKey, guestPerms, generation);
    return guestPerms;
  }

  const role = chosen.role;
  const scopeType = role.scope;
  const societyId = chosen.society ? chosen.society._id.toString() : null;

  const resolved = {
    role: role.name,
    scope: {
      type: scopeType,
      societyId: societyId,
    },
    permissions: {},
  };

  // 2. SB Branch Counselor bypass (super_admin)
  if (role.name === "sb_branch_counselor" || role.level === "super_admin") {
    const allPermissions = await Permission.find({});

    // Super admin gets 'full' access for every permission
    allPermissions.forEach((perm) => {
      resolved.permissions[perm.key] = "full";
    });

    // Also populate module-level shortcuts as 'full'
    const modules = [...new Set(allPermissions.map((p) => p.module))];
    modules.forEach((mod) => {
      resolved.permissions[mod] = "full";
    });

    setCache(cacheKey, resolved, generation);
    return resolved;
  }

  // 3. Otherwise, fetch all RolePermission entries for that role
  const rolePermissions = await RolePermission.find({
    role: role._id,
  }).populate("permission");

  // Group by module to calculate highest level per module
  const moduleHighest = {};

  // Initialize all permissions with 'none'
  const allPermissions = await Permission.find({});
  allPermissions.forEach((perm) => {
    resolved.permissions[perm.key] = "none";
  });

  rolePermissions.forEach((rp) => {
    if (rp.permission) {
      const key =
        rp.permission.key || `${rp.permission.module}:${rp.permission.action}`;
      const level = rp.accessLevel;

      resolved.permissions[key] = level;

      // Track highest level per module
      const mod = rp.permission.module;
      const currentPriority = ACCESS_LEVEL_PRIORITY[level] || 0;
      const existingHighest = moduleHighest[mod];
      const existingPriority = ACCESS_LEVEL_PRIORITY[existingHighest] || 0;

      if (currentPriority > existingPriority) {
        moduleHighest[mod] = level;
      }
    }
  });

  // Populate module level keys
  Object.keys(moduleHighest).forEach((mod) => {
    resolved.permissions[mod] = moduleHighest[mod];
  });

  // Ensure every module has a default value (like 'none') if not set
  const allModules = [...new Set(allPermissions.map((p) => p.module))];
  allModules.forEach((mod) => {
    if (!resolved.permissions[mod]) {
      resolved.permissions[mod] = "none";
    }
  });

  setCache(cacheKey, resolved, generation);
  return resolved;
}

/**
 * Set cache entry
 */
let invalidations = 0;

// Another backend instance changed a role or appointment: drop the same entries here.
onInvalidate("permissions", ({ userIds, all }) => {
  invalidations += 1;
  if (all) cache.clear();
  else (userIds || []).forEach((id) => cache.invalidatePrefix(`${id}|`));
});
function setCache(key, data, generation) {
  if (generation !== invalidations) return; // invalidated mid-read: do not cache
  cache.set(key, data);
}

/**
 * Clear the permissions cache for a specific user, or clear everything.
 * Prefer invalidateCache(userId) or invalidateCacheForRole(roleId) - both
 * invalidate only the affected users. Call clear() with no argument only
 * when every cached entry is genuinely suspect.
 */
function invalidateCache(userId) {
  invalidations += 1;
  if (userId) {
    cache.invalidatePrefix(`${userId}|`);
    publishInvalidate("permissions", { userIds: [String(userId)] });
  } else {
    cache.clear();
    publishInvalidate("permissions", { all: true });
  }
}

/**
 * Invalidate the cached permissions of every user currently assigned the
 * given role. Use this when a Role's definition or its RolePermission
 * mappings change - those changes affect every holder of that role, not a
 * single user, so a plain invalidateCache(userId) can't target them, but a
 * global clear() would also punish every unrelated user's still-valid cache.
 */
async function invalidateCacheForRole(roleId) {
  if (!roleId) return;
  invalidations += 1;
  if (mongoose.connection.readyState === 1) {
    const appointed = await Appointment.distinct("user", { role: roleId });
    appointed.forEach((user) => cache.invalidatePrefix(`${user}|`));
    publishInvalidate("permissions", { userIds: appointed.map(String) });
  }
}

/**
 * Returns default guest permissions.
 */
function getGuestPermissions() {
  return {
    role: "guest",
    scope: {
      type: "none",
      societyId: null,
    },
    permissions: {},
  };
}

module.exports = {
  resolvePermissions,
  invalidateCache,
  invalidateCacheForRole,
};
