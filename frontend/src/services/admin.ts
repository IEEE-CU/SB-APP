import api from "@/lib/api";
import type { ApiResponse, PaginatedResponse } from "@/types/api";

export interface AuditEntry {
  id: string;
  user: { id: string; name: string; email: string } | null;
  action: string;
  module: string;
  result: string | null;
  reason: string | null;
  timestamp: string;
}

export interface Role {
  id: string;
  name: string;
  displayName: string;
}

export interface Permission {
  id: string;
  module: string;
  action: string;
  key: string;
}

export const ACCESS_LEVELS = [
  ["none", "No access"],
  ["limited_own_scope", "Own unit only"],
  ["approval", "Approval"],
  ["full", "Full"],
] as const;

export type AccessLevelValue = (typeof ACCESS_LEVELS)[number][0];

export const adminService = {
  auditLogs: (params: Record<string, string | number>, signal?: AbortSignal) =>
    api.get<PaginatedResponse<AuditEntry>>("/audit-logs", { params, signal }),
  roles: (signal?: AbortSignal) =>
    api.get<ApiResponse<Role[]>>("/roles", { params: { limit: 100 }, signal }),
  permissions: (signal?: AbortSignal) =>
    api.get<ApiResponse<Record<string, Permission[]>>>("/permissions", {
      signal,
    }),
  rolePermissions: (role: string, signal?: AbortSignal) =>
    api.get<
      ApiResponse<{ permission: Permission; accessLevel: AccessLevelValue }[]>
    >("/role-permissions", { params: { role }, signal }),
  setRolePermission: (
    role: string,
    permission: string,
    accessLevel: AccessLevelValue,
  ) => api.post("/role-permissions", { role, permission, accessLevel }),
  resetPassword: (userId: string, newPassword: string) =>
    api.post(`/users/${userId}/reset-password`, { newPassword }),
};
