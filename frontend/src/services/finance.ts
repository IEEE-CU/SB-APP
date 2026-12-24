import api from "@/lib/api";
import type { ApiResponse } from "@/types/api";

export interface Transaction {
  id: string;
  type: "INCOME" | "EXPENSE";
  amount: number;
  category: string;
  description: string;
  date: string;
  approvalStatus: "PENDING" | "APPROVED" | "REJECTED";
  createdBy?: string;
  editedByIds?: string[];
  updatedAt: string;
  reversalOf?: string;
  approvedBy: { id: string; name: string } | string | null;
  notes?: string;
}

export interface TransactionInput {
  type: Transaction["type"];
  amount: string;
  category: string;
  description: string;
  date: string;
}

/** The most the server returns in one list. */
export const LIST_LIMIT = 500;

export const financeService = {
  list: (societyId: string, signal?: AbortSignal) =>
    api.get<ApiResponse<Transaction[]>>(`/transactions/society/${societyId}`, {
      params: { limit: LIST_LIMIT },
      signal,
    }),
  create: (societyId: string, data: TransactionInput) =>
    api.post("/transactions", { ...data, societyId }),
  update: (id: string, data: TransactionInput) =>
    api.put(`/transactions/${id}`, data),
  remove: (id: string) => api.delete(`/transactions/${id}`),
  /** `updatedAt` is the version that was read: a later change is refused. */
  decide: (row: Transaction, decision: "approve" | "reject") =>
    api.patch(`/transactions/${row.id}/${decision}`, {
      updatedAt: row.updatedAt,
    }),
  reverse: (id: string) => api.post(`/transactions/${id}/reverse`, {}),
};
