import api from "@/lib/api";
import type { ApiResponse } from "@/types/api";

export interface Note {
  id: string;
  title: string;
  /** Sanitized HTML. */
  content: string;
  isPublic: boolean;
  authorId: { id: string; name: string } | string;
  updatedAt: string;
}

export interface NoteInput {
  title: string;
  content: string;
  isPublic: boolean;
}

const base = (societyId: string) => `/societies/${societyId}/notes`;

export const notesService = {
  list: (societyId: string, signal?: AbortSignal) =>
    api.get<ApiResponse<Note[]>>(base(societyId), { signal }),
  create: (societyId: string, data: NoteInput) =>
    api.post<ApiResponse<Note>>(base(societyId), data),
  update: (societyId: string, id: string, data: Partial<NoteInput>) =>
    api.put<ApiResponse<Note>>(`${base(societyId)}/${id}`, data),
  remove: (societyId: string, id: string) =>
    api.delete<ApiResponse<null>>(`${base(societyId)}/${id}`),
};
