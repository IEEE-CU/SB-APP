/**
 * Shared permission level hierarchy used across PermissionGate, ProtectedRoute, and usePermissions.
 * Maps access level names to numeric priority for comparison.
 */
export const ACCESS_LEVELS: Record<string, number> = {
  none: 0,
  read: 1,
  view: 1,
  write: 2,
  create: 2,
  edit: 2,
  delete: 3,
  admin: 3,
  superadmin: 4,
};

export const SUPER_ADMIN_ROLES = [
  "sb_branch_counselor",
  "local_advisory_committee",
];

export function isSuperAdmin(userRole?: string | null): boolean {
  return Boolean(
    userRole && SUPER_ADMIN_ROLES.includes(userRole.toLowerCase()),
  );
}

export function meetsRequiredLevel(
  userAccessLevel: string,
  requiredAction: string,
  userRole?: string,
): boolean {
  if (isSuperAdmin(userRole)) {
    return true;
  }
  const userLevel = ACCESS_LEVELS[userAccessLevel] ?? 0;
  const requiredLevel = ACCESS_LEVELS[requiredAction] ?? 1;
  return userLevel >= requiredLevel;
}
