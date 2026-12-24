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

export type RosterKind = "office-bearers" | "members";

export const societyService = {
  getRoster: (societyId: string, kind: RosterKind, signal?: AbortSignal) =>
    api.get<ApiResponse<any[]>>(`/societies/${societyId}/${kind}`, { signal }),
  addRosterEntry: (societyId: string, kind: RosterKind, data: object) =>
    api.post(`/societies/${societyId}/${kind}`, data),
  updateRosterEntry: (
    societyId: string,
    kind: RosterKind,
    id: string,
    data: object,
  ) => api.put(`/societies/${societyId}/${kind}/${id}`, data),
  removeRosterEntry: (societyId: string, kind: RosterKind, id: string) =>
    api.delete(`/societies/${societyId}/${kind}/${id}`),
  getSocieties: (
    page = 1,
    limit = 20,
    includeInactive = false,
    signal?: AbortSignal,
  ) =>
    api.get<PaginatedResponse<Society>>("/societies", {
      params: {
        page,
        limit,
        ...(includeInactive ? { includeInactive: true } : {}),
      },
      signal,
    }),
  getSociety: (id: string, signal?: AbortSignal) =>
    api.get<ApiResponse<Society>>(`/societies/${id}`, { signal }),
  createSociety: (data: SaveSocietyPayload) =>
    api.post<ApiResponse<Society>>("/societies", data),
  updateSociety: (id: string, data: Partial<SaveSocietyPayload>) =>
    api.patch<ApiResponse<Society>>(`/societies/${id}`, data),
  retireSociety: (id: string) =>
    api.patch<ApiResponse<Society>>(`/societies/${id}/retire`),
  restoreSociety: (id: string) =>
    api.patch<ApiResponse<Society>>(`/societies/${id}/restore`),
  getSocietyTerms: (societyId: string, signal?: AbortSignal) =>
    api.get<ApiResponse<any[]>>(`/societies/${societyId}/terms`, { signal }),
  createSocietyTerm: (societyId: string, data: any) =>
    api.post<ApiResponse<any>>(`/societies/${societyId}/terms`, data),
  updateHandoverChecklist: (societyId: string, termId: string, data: any) =>
    api.patch<ApiResponse<any>>(
      `/societies/${societyId}/terms/${termId}/handover`,
      data,
    ),
};
