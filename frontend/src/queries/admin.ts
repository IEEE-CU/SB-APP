import type { PaginatedResponse } from "@/types/api";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { queryKey, staleTimeFor } from "@/lib/queryClient";
import { adminService, type AuditEntry } from "@/services/admin";
import { useScope } from "./useScope";

export function useAuditLogs(params: Record<string, string | number>) {
  const { scope, enabled } = useScope();
  return useQuery<PaginatedResponse<AuditEntry>>({
    queryKey: queryKey("audit", scope, "list", params),
    queryFn: ({ signal }) =>
      adminService.auditLogs(params, signal).then((r) => r.data),
    enabled: enabled,
    staleTime: 0,
    placeholderData: keepPreviousData,
  });
}

export function useRoles() {
  const { scope, enabled } = useScope();
  return useQuery({
    queryKey: queryKey("permissions", scope, "roles"),
    queryFn: ({ signal }) =>
      adminService.roles(signal).then((r) => r.data?.data ?? []),
    enabled: enabled,
    staleTime: staleTimeFor("permissions"),
  });
}

export function usePermissionList() {
  const { scope, enabled } = useScope();
  return useQuery({
    queryKey: queryKey("permissions", scope, "all"),
    queryFn: ({ signal }) =>
      adminService.permissions(signal).then((r) => r.data?.data ?? {}),
    enabled: enabled,
    staleTime: staleTimeFor("permissions"),
  });
}

export function useRolePermissions(role: string) {
  const { scope, enabled } = useScope();
  return useQuery({
    queryKey: queryKey("permissions", scope, "role", role),
    queryFn: ({ signal }) =>
      adminService
        .rolePermissions(role, signal)
        .then((r) => r.data?.data ?? []),
    enabled: enabled && !!role,
    staleTime: staleTimeFor("permissions"),
  });
}
