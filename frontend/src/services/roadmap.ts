import api from "@/lib/api";
import type { ApiResponse } from "@/types/api";

export interface Sprint {
  id: string;
  name: string;
  goal: string;
  startDate: string;
  endDate: string;
  status: "planned" | "active" | "completed";
  totalPoints: number;
  completedPoints: number;
}

export interface Milestone {
  id: string;
  title: string;
  description: string;
  dueDate: string;
  status: "pending" | "in_progress" | "achieved";
}

export type RoadmapKind = "sprints" | "milestones";

const base = (societyId: string, kind: RoadmapKind) =>
  `/societies/${societyId}/roadmap/${kind}`;

export const roadmapService = {
  list: <T>(societyId: string, kind: RoadmapKind, signal?: AbortSignal) =>
    api.get<ApiResponse<T[]>>(base(societyId, kind), { signal }),
  create: (societyId: string, kind: RoadmapKind, data: object) =>
    api.post<ApiResponse<{ id: string }>>(base(societyId, kind), data),
  update: (societyId: string, kind: RoadmapKind, id: string, data: object) =>
    api.put<ApiResponse<{ id: string }>>(
      `${base(societyId, kind)}/${id}`,
      data,
    ),
  remove: (societyId: string, kind: RoadmapKind, id: string) =>
    api.delete<ApiResponse<null>>(`${base(societyId, kind)}/${id}`),
};
