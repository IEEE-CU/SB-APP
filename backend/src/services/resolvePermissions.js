const mongoose = require("mongoose");
const UserRole = require("../models/UserRole");
const Appointment = require("../models/Appointment");
const RolePermission = require("../models/RolePermission");

const Permission = require("../models/Permission");
const { TtlCache } = require("../utils/cache");
const requestContext = require("../utils/requestContext");
const { selectAppointment } = require("./appointments");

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
  if (!bypassCache) {
    const cached = cache.get(cacheKey);
    if (cached) {
      return cached;
    }
  }

  // 1. Look up user's assigned role
  const selection = await selectAppointment(userId, unitId);
  const userRole = selection.managed
    ? selection.chosen
    : await UserRole.findOne({ user: userId })
        .populate("role")
        .populate("society");

  if (!userRole || !userRole.role) {
    const guestPerms = getGuestPermissions();
    setCache(cacheKey, guestPerms);
    return guestPerms;
  }

  const role = userRole.role;
  const scopeType = role.scope;
  const societyId = userRole.society ? userRole.society._id.toString() : null;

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

    setCache(cacheKey, resolved);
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

  setCache(cacheKey, resolved);
  return resolved;
}

/**
 * Set cache entry
 */
function setCache(key, data) {
  cache.set(key, data);
}

/**
 * Clear the permissions cache for a specific user, or clear everything.
 * Prefer invalidateCache(userId) or invalidateCacheForRole(roleId) - both
 * invalidate only the affected users. Call clear() with no argument only
 * when every cached entry is genuinely suspect.
 */
function invalidateCache(userId) {
  if (userId) {
    cache.invalidatePrefix(`${userId}|`);
  } else {
    cache.clear();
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
  const holders = await UserRole.find({ role: roleId }).select("user").lean();
  holders.forEach((holder) => cache.invalidatePrefix(`${holder.user}|`));
  if (mongoose.connection.readyState === 1) {
    const appointed = await Appointment.distinct("user", { role: roleId });
    appointed.forEach((user) => cache.invalidatePrefix(`${user}|`));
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
