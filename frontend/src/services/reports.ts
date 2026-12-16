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
  getReports: (page = 1, limit = 20) =>
    api.get<PaginatedResponse<Report>>("/reports", {
      params: { page, limit },
    }),
  getReport: (id: string) => api.get<ApiResponse<Report>>(`/reports/${id}`),
  createReport: (data: SaveReportPayload) =>
    api.post<ApiResponse<Report>>("/reports", toReportPayload(data)),
  updateReport: (id: string, data: Partial<SaveReportPayload>) =>
    api.patch<ApiResponse<Report>>(`/reports/${id}`, data),
  deleteReport: (id: string) => api.delete<ApiResponse<null>>(`/reports/${id}`),
};
