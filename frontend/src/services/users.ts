import api from "@/lib/api";
import type { ApiResponse, PaginatedResponse } from "@/types/api";
import type { User } from "@/types/models";

export interface UserRoleEntry {
  id: string;
  name: string;
  email: string;
  role: string | null;
  societyId: string | null;
  roleKey?: string | null;
}

export interface RoleDefinition {
  _id?: string;
  id?: string;
  name: string;
  displayName: string;
  level: string;
  scope: string;
  description?: string;
  isSystemRole?: boolean;
}

export interface InviteUserResponse {
  token: string;
  user: {
    id: string;
    email: string;
    name: string;
    role: string;
  };
}

export const userService = {
  getUsers: (page = 1, limit = 20, signal?: AbortSignal) =>
    api.get<PaginatedResponse<User>>("/users", {
      params: { page, limit },
      signal,
    }),
  getUser: (id: string, signal?: AbortSignal) =>
    api.get<ApiResponse<User>>(`/users/${id}`, { signal }),
  updateUser: (id: string, data: Partial<Pick<User, "name" | "avatarUrl">>) =>
    api.patch<ApiResponse<User>>(`/users/${id}`, data),
  getUserRoles: (signal?: AbortSignal) =>
    api.get<ApiResponse<UserRoleEntry[]>>("/user-roles", { signal }),
  assignUserRole: (
    userId: string,
    data: { role: string; societyId?: string | null },
  ) =>
    api.put<
      ApiResponse<{ id: string; role: string; societyId: string | null }>
    >(`/user-roles/${userId}`, data),
  getRoles: (limit = 100, signal?: AbortSignal) =>
    api.get<PaginatedResponse<RoleDefinition>>("/roles", {
      params: { page: 1, limit },
      signal,
    }),
  inviteUser: (data: { name: string; email: string; password: string }) =>
    api.post<ApiResponse<InviteUserResponse>>("/auth/register", data),
};
