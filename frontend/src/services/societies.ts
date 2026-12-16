import api from "@/lib/api";
import type { ApiResponse, PaginatedResponse } from "@/types/api";
import type { Society, SocietyType } from "@/types/models";

export interface SaveSocietyPayload {
  name: string;
  shortName?: string;
  description?: string;
  type?: SocietyType;
  budget?: number;
}

export const societyService = {
  getSocieties: (page = 1, limit = 20, includeInactive = false) =>
    api.get<PaginatedResponse<Society>>("/societies", {
      params: {
        page,
        limit,
        ...(includeInactive ? { includeInactive: true } : {}),
      },
    }),
  getSociety: (id: string) => api.get<ApiResponse<Society>>(`/societies/${id}`),
  createSociety: (data: SaveSocietyPayload) =>
    api.post<ApiResponse<Society>>("/societies", data),
  updateSociety: (id: string, data: Partial<SaveSocietyPayload>) =>
    api.patch<ApiResponse<Society>>(`/societies/${id}`, data),
  retireSociety: (id: string) =>
    api.patch<ApiResponse<Society>>(`/societies/${id}/retire`),
  restoreSociety: (id: string) =>
    api.patch<ApiResponse<Society>>(`/societies/${id}/restore`),
  getSocietyTerms: (societyId: string) =>
    api.get<ApiResponse<any[]>>(`/societies/${societyId}/terms`),
  createSocietyTerm: (societyId: string, data: any) =>
    api.post<ApiResponse<any>>(`/societies/${societyId}/terms`, data),
  updateHandoverChecklist: (societyId: string, termId: string, data: any) =>
    api.patch<ApiResponse<any>>(
      `/societies/${societyId}/terms/${termId}/handover`,
      data,
    ),
};
