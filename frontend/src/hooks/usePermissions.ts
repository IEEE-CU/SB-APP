import { useAuthStore } from "@/store/authStore";
import type { AccessLevel } from "@/types/models";
import {
  isSuperAdmin as checkSuperAdmin,
  meetsRequiredLevel,
} from "@/lib/permissionLevels";

export function usePermissions() {
  const { permissions, fetchPermissions, userRole, user } = useAuthStore();

  const effectiveRole = userRole || (user as any)?.role || "";
  const isSuperAdmin = checkSuperAdmin(effectiveRole);

  const getAccessLevel = (module: string, action?: string): AccessLevel => {
    const exactMatch = action
      ? permissions.find((p) => p.module === module && p.action === action)
      : undefined;
    const perm =
      exactMatch ??
      permissions.find((p) => p.module === module && p.action === undefined);
    if (perm?.accessLevel) return perm.accessLevel;
    return "none";
  };

  const hasAccess = (module: string, action: string = "read"): boolean => {
    if (isSuperAdmin) return true;
    const userAccessLevel = getAccessLevel(module, action);
    return meetsRequiredLevel(userAccessLevel, action, effectiveRole);
  };

  return {
    permissions,
    getAccessLevel,
    hasAccess,
    fetchPermissions,
    userRole: effectiveRole,
    isSuperAdmin,
  };
}
