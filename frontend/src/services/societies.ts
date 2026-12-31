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

export interface HandoverOfficer {
  userId: string;
  name: string;
  role: string;
  position: string;
  pending: boolean;
  /** approved, but its dates do not cover today */
  lapsed: boolean;
  openTasks: number;
}

export interface HandoverPreview {
  society: { id: string; name: string };
  officers: HandoverOfficer[];
  positions: { role: string; position: string }[];
  candidates: { id: string; name: string; email: string }[];
  term: { id: string; academicYear: string; checklistDone: boolean } | null;
  nextAcademicYear: string;
  /** only sent to the super admin */
  budget?: number;
}

export interface HandoverRequest {
  academicYear: string;
  officers: { role: string; userId: string }[];
  notes: string;
  budget?: string;
  keepAsMembers: boolean;
  acceptIncomplete: boolean;
}

export interface HandoverSummary {
  academicYear: string;
  started: number;
  ended: number;
  movedTasks: number;
}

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
  getHandover: (societyId: string, signal?: AbortSignal) =>
    api.get<ApiResponse<HandoverPreview>>(`/societies/${societyId}/handover`, {
      signal,
    }),
  handOver: (societyId: string, data: HandoverRequest) =>
    api.post<ApiResponse<HandoverSummary>>(
      `/societies/${societyId}/handover`,
      data,
    ),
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
