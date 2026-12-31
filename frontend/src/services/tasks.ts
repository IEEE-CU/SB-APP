import api from "@/lib/api";

export type Priority = "LOW" | "MEDIUM" | "HIGH" | "URGENT";
export type StatusCategory = "open" | "done" | "cancelled";

export interface Person {
  id: string;
  name: string;
}

export interface TaskStatus {
  id: string;
  name: string;
  color: string;
  category: StatusCategory;
  societyId?: string;
  position?: number;
}

export interface TaskListInfo {
  id: string;
  name: string;
  societyId: string;
  projectId?: string | null;
  eventId?: string | null;
  project?: { id: string; title: string } | null;
  event?: { id: string; title: string } | null;
}

export interface TaskUnit {
  id: string;
  name: string;
  shortName?: string | null;
  canView: boolean;
  canCreate: boolean;
  canManage: boolean;
}

export interface TaskMeta {
  userId: string;
  unitId: string | null;
  units: TaskUnit[];
  statuses: TaskStatus[];
  lists: TaskListInfo[];
  members: Person[];
  projects: { id: string; title: string }[];
  events: { id: string; title: string }[];
}

export interface TaskCard {
  id: string;
  title: string;
  description?: string | null;
  label?: string | null;
  priority: Priority;
  dueDate?: string | null;
  isPrivate: boolean;
  createdById?: string | null;
  parentId?: string | null;
  societyId: string;
  society?: { id: string; name: string; shortName?: string | null } | null;
  list?: { id: string; name: string } | null;
  status: TaskStatus;
  completed: boolean;
  assignees: Person[];
  blockedBy: string[];
  blocked: boolean;
  subtaskCount: number;
  subtaskDone: number;
  checklistCount: number;
  checklistDone: number;
  commentCount: number;
  attachmentCount: number;
}

export interface ChecklistItem {
  id: string;
  text: string;
  done: boolean;
}

export interface TaskDetail extends TaskCard {
  creator?: Person | null;
  parent?: { id: string; title: string } | null;
  checklist: ChecklistItem[];
  subtasks: TaskCard[];
  blockers: { id: string; title: string }[];
  comments: {
    id: string;
    body: string;
    createdAt: string;
    author?: Person | null;
    canDelete: boolean;
  }[];
  activity: {
    id: string;
    text: string;
    createdAt: string;
    actor?: Person | null;
  }[];
  attachments: {
    id: string;
    fileName: string;
    mimeType: string;
    size: number;
    uploadedBy?: Person | null;
    canDelete: boolean;
  }[];
  can: {
    edit: boolean;
    contribute: boolean;
    comment: boolean;
    delete: boolean;
    share: boolean;
  };
}

export interface TaskPage {
  data: TaskCard[];
  total: number;
  truncated: boolean;
  /** Only on My Work: the statuses of every unit represented in it. */
  statuses?: TaskStatus[];
}

export interface TaskFilter {
  societyId?: string;
  listId?: string;
  mine?: "true";
  overdue?: "true";
  q?: string;
}

export interface TaskTemplate {
  key: string;
  name: string;
  description: string;
  nameLabel: string;
  nameRequired: boolean;
  dateLabel: string;
  steps: { title: string; position: string; days: number }[];
}

export interface TaskSchedule {
  id: string;
  societyId: string;
  title: string;
  dueDay: number;
  position: string;
  active: boolean;
}

type Body = Record<string, unknown>;
const data = <T>(r: { data: { data: T } }) => r.data.data;

export const taskService = {
  meta: (societyId: string | undefined, signal?: AbortSignal) =>
    api
      .get<{ data: TaskMeta }>("/tasks/meta", {
        params: { societyId },
        signal,
      })
      .then(data),
  list: (params: TaskFilter, signal?: AbortSignal) =>
    api
      .get<TaskPage>("/tasks", { params, signal })
      .then((r): TaskPage => r.data),
  mine: (signal?: AbortSignal) =>
    api.get<TaskPage>("/tasks/my", { signal }).then((r): TaskPage => r.data),
  get: (id: string, signal?: AbortSignal) =>
    api.get<{ data: TaskDetail }>(`/tasks/${id}`, { signal }).then(data),
  create: (body: Body) =>
    api.post<{ data: TaskCard }>("/tasks", body).then(data),
  update: (id: string, body: Body) => api.patch(`/tasks/${id}`, body),
  remove: (id: string) => api.delete(`/tasks/${id}`),

  addItem: (id: string, text: string) =>
    api.post(`/tasks/${id}/checklist`, { text }),
  updateItem: (id: string, itemId: string, body: Body) =>
    api.patch(`/tasks/${id}/checklist/${itemId}`, body),
  removeItem: (id: string, itemId: string) =>
    api.delete(`/tasks/${id}/checklist/${itemId}`),

  addComment: (id: string, body: string, mentions: string[]) =>
    api.post(`/tasks/${id}/comments`, { body, mentions }),
  removeComment: (id: string, commentId: string) =>
    api.delete(`/tasks/${id}/comments/${commentId}`),

  attach: (id: string, file: File) => {
    const form = new FormData();
    form.append("file", file);
    return api.post(`/tasks/${id}/attachments`, form);
  },
  download: (id: string, attachmentId: string) =>
    api
      .get<Blob>(`/tasks/${id}/attachments/${attachmentId}`, {
        responseType: "blob",
      })
      .then((r) => r.data),
  detach: (id: string, attachmentId: string) =>
    api.delete(`/tasks/${id}/attachments/${attachmentId}`),

  templates: (signal?: AbortSignal) =>
    api
      .get<{ data: TaskTemplate[] }>("/tasks/templates", { signal })
      .then(data),
  useTemplate: (key: string, body: Body) =>
    api.post<{ data: TaskCard }>(`/tasks/templates/${key}`, body).then(data),
  schedules: (societyId: string, signal?: AbortSignal) =>
    api
      .get<{ data: TaskSchedule[] }>("/tasks/schedules", {
        params: { societyId },
        signal,
      })
      .then(data),
  addSchedule: (body: Body) => api.post("/tasks/schedules", body),
  updateSchedule: (id: string, body: Body) =>
    api.patch(`/tasks/schedules/${id}`, body),
  removeSchedule: (id: string) => api.delete(`/tasks/schedules/${id}`),

  addList: (body: Body) => api.post("/tasks/lists", body),
  updateList: (id: string, body: Body) => api.patch(`/tasks/lists/${id}`, body),
  removeList: (id: string) => api.delete(`/tasks/lists/${id}`),
  addStatus: (body: Body) => api.post("/tasks/statuses", body),
  updateStatus: (id: string, body: Body) =>
    api.patch(`/tasks/statuses/${id}`, body),
  removeStatus: (id: string, moveTo?: string) =>
    api.delete(`/tasks/statuses/${id}`, { params: { moveTo } }),
};
