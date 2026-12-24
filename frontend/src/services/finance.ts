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

/** The most the server returns in one request. */
const PAGE = 500;

export const financeService = {
  /** Every entry: the totals and the status filter need the old ones too. */
  list: async (societyId: string, signal?: AbortSignal) => {
    const rows: Transaction[] = [];
    for (let after: string | undefined; ;) {
      // walked by id, so an edit or a deletion meanwhile cannot make one be skipped
      const res = await api.get<ApiResponse<Transaction[]>>(
        `/transactions/society/${societyId}`,
        { params: { limit: PAGE, order: "id", after }, signal },
      );
      const batch = res.data?.data ?? [];
      rows.push(...batch);
      if (batch.length < PAGE) break;
      after = batch[batch.length - 1].id;
    }
    return rows.sort(
      (a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id),
    );
  },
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
