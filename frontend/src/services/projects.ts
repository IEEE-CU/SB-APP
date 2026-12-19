import api from "@/lib/api";
import type { ApiResponse, PaginatedResponse } from "@/types/api";
import type {
  CreateProjectPayload,
  Project,
  UpdateProjectPayload,
} from "@/types/models";

export const projectService = {
  getProjects: (page = 1, limit = 20, signal?: AbortSignal) =>
    api.get<PaginatedResponse<Project>>("/projects", {
      params: { page, limit },
      signal,
    }),
  getProject: (id: string, signal?: AbortSignal) =>
    api.get<ApiResponse<Project>>(`/projects/${id}`, { signal }),
  createProject: (data: CreateProjectPayload) =>
    api.post<ApiResponse<Project>>("/projects", data),
  updateProject: (id: string, data: UpdateProjectPayload) =>
    api.patch<ApiResponse<Project>>(`/projects/${id}`, data),
  deleteProject: (id: string) =>
    api.delete<ApiResponse<null>>(`/projects/${id}`),
};
