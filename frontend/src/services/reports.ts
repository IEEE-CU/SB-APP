import api from "@/lib/api";
import type { ApiResponse, PaginatedResponse } from "@/types/api";
import type { Report } from "@/types/models";
import { toReportPayload } from "@/lib/backendPayload";

export interface SaveReportPayload {
  title: string;
  content: string;
  type?: "financial" | "activity" | "general";
  societyId?: string;
  status?: "DRAFT" | "SUBMITTED";
}

export const reportService = {
  getReports: (
    page = 1,
    limit = 20,
    signal?: AbortSignal,
    filters: { societyId?: string; status?: string } = {},
  ) =>
    api.get<PaginatedResponse<Report>>("/reports", {
      params: { ...filters, page, limit },
      signal,
    }),
  /** `updatedAt` is the version that was read: a later change is refused. */
  approveReport: (id: string, updatedAt: string) =>
    api.post(`/reports/${id}/approve`, { updatedAt }),
  getReport: (id: string, signal?: AbortSignal) =>
    api.get<ApiResponse<Report>>(`/reports/${id}`, { signal }),
  createReport: (data: SaveReportPayload) =>
    api.post<ApiResponse<Report>>("/reports", toReportPayload(data)),
  updateReport: (id: string, data: Partial<SaveReportPayload>) =>
    api.patch<ApiResponse<Report>>(`/reports/${id}`, data),
  deleteReport: (id: string) => api.delete<ApiResponse<null>>(`/reports/${id}`),
};
