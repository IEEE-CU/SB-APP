import { useState } from "react";
import { Plus, Wallet } from "lucide-react";
import { useSearchParams } from "react-router-dom";
import toast from "react-hot-toast";
import {
  Badge,
  Button,
  ConfirmModal,
  DataTable,
  EmptyState,
  Input,
  LoadingSpinner,
  Modal,
  PageHeader,
  StatTile,
} from "@/components/ui";
import type { Column } from "@/components/ui/DataTable";
import FilterNote from "@/components/ui/FilterNote";
import { inTerm, parseTerm, termLabel } from "@/lib/term";
import { Select, Textarea } from "@/components/ui/Input";
import { usePermissions } from "@/hooks/usePermissions";
import { extractServerError, formatDay, toLocalDateKey } from "@/lib/format";
import { useTransactions } from "@/queries/finance";
import { useWrite } from "@/queries/useWrite";
import {
  financeService,
  type Transaction,
  type TransactionInput,
} from "@/services/finance";
import { useAuthStore } from "@/store/authStore";
import { useSocietyStore } from "@/store/societyStore";

const money = (value: number) =>
  `₹${value.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;

const TONE = {
  PENDING: "warning",
  APPROVED: "success",
  REJECTED: "danger",
} as const;

type Action = "delete" | "approve" | "reject" | "reverse";

const CONFIRM: Record<Action, [string, string, string]> = {
  delete: ["Delete", "This pending entry is removed.", "Deleted"],
  approve: ["Approve", "It then counts towards the balance.", "Approved"],
  reject: ["Reject", "It is kept on record and does not count.", "Rejected"],
  reverse: [
    "Reverse",
    "An opposite entry is created and waits for approval.",
    "Reversal created",
  ],
};

function TransactionModal({
  initial,
  onClose,
  onSave,
}: {
  initial: Transaction | null;
  onClose: () => void;
  onSave: (input: TransactionInput) => Promise<void>;
}) {
  const [form, setForm] = useState<TransactionInput>({
    type: initial?.type ?? "EXPENSE",
    amount: initial ? String(initial.amount) : "",
    category: initial?.category ?? "",
    description: initial?.description ?? "",
    date: initial?.date.slice(0, 10) ?? toLocalDateKey(new Date()),
  });
  const [saving, setSaving] = useState(false);
  const set =
    (key: keyof TransactionInput) => (e: { target: { value: string } }) =>
      setForm((f) => ({ ...f, [key]: e.target.value }));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    try {
      await onSave(form);
      onClose();
    } catch {
      // the caller has shown why
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      isOpen
      onClose={() => !saving && onClose()}
      title={initial ? "Edit entry" : "New entry"}
    >
      <form onSubmit={submit} inert={saving} className="space-y-3">
        <div className="grid grid-cols-2 gap-3">
          <Select
            id="tx-type"
            label="Type"
            value={form.type}
            onChange={set("type")}
          >
            <option value="EXPENSE">Expense</option>
            <option value="INCOME">Income</option>
          </Select>
          <Input
            id="tx-amount"
            type="number"
            min="0"
            step="0.01"
            label="Amount (₹) *"
            value={form.amount}
            onChange={set("amount")}
            required
          />
          <Input
            id="tx-category"
            label="Category *"
            value={form.category}
            onChange={set("category")}
            required
          />
          <Input
            id="tx-date"
            type="date"
            label="Date *"
            value={form.date}
            onChange={set("date")}
            required
          />
        </div>
        <Textarea
          id="tx-description"
          label="Description *"
          rows={2}
          value={form.description}
          onChange={set("description")}
          required
        />
        <div className="flex justify-end gap-2 pt-2 border-t border-hairline">
          <Button type="button" variant="secondary" size="sm" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" size="sm" loading={saving}>
            Save
          </Button>
        </div>
      </form>
    </Modal>
  );
}

/** Income and expenses of the unit picked in the sidebar. */
export default function FinancePage() {
  const societyId = useSocietyStore((s) => s.activeSocietyId);
  const userId = useAuthStore((s) => s.user?.id);
  const { hasAccess, isSuperAdmin } = usePermissions();
  const canView = hasAccess("finance", "view");
  const canCreate = hasAccess("finance", "create");
  const canEdit = hasAccess("finance", "edit");
  const canDelete = hasAccess("finance", "delete");
  const canApprove = hasAccess("finance", "approve");

  const query = useTransactions(societyId, { enabled: canView });
  const rows = query.data ?? [];
  const [status, setStatus] = useState("");
  // set by the dashboard's figure, for the unit it was about
  const [params, setParams] = useSearchParams();
  const term =
    params.get("unit") === societyId ? parseTerm(params.get("term")) : null;
  const [editing, setEditing] = useState<{ row: Transaction | null } | null>(
    null,
  );
  const [confirming, setConfirming] = useState<{
    action: Action;
    row: Transaction;
  } | null>(null);

  const save = useWrite("finance", async (input: TransactionInput) => {
    if (editing?.row) await financeService.update(editing.row.id, input);
    else await financeService.create(societyId!, input);
  });
  const act = useWrite(
    "finance",
    ({ action, row }: { action: Action; row: Transaction }) => {
      if (action === "delete") return financeService.remove(row.id);
      if (action === "reverse") return financeService.reverse(row.id);
      return financeService.decide(row, action);
    },
  );

  const onSave = async (input: TransactionInput) => {
    try {
      await save.mutateAsync(input);
      toast.success("Saved");
    } catch (err) {
      toast.error(extractServerError(err, "Could not save"));
      throw err;
    }
  };

  const onConfirm = async () => {
    try {
      await act.mutateAsync(confirming!);
      toast.success(CONFIRM[confirming!.action][2]);
    } catch (err) {
      toast.error(extractServerError(err, "That did not work"));
      // the entry may have changed: show it as it is now
      void query.refetch();
    } finally {
      setConfirming(null);
    }
  };

  // summed in paise so that decimals do not drift
  const total = (type: Transaction["type"]) =>
    rows
      .filter((r) => r.approvalStatus === "APPROVED" && r.type === type)
      .reduce((sum, r) => sum + Math.round(r.amount * 100), 0) / 100;
  const income = total("INCOME");
  const expense = total("EXPENSE");

  // the server describes a reversal by the original's id, which means nothing to a reader
  const title = (row: Transaction) => {
    const original = rows.find((r) => r.id === row.reversalOf);
    return original ? `Reversal of ${original.description}` : row.description;
  };

  const actions = (row: Transaction) => {
    const list: [Action | "edit", string][] = [];
    if (row.approvalStatus === "PENDING") {
      // nobody but an administrator may approve what they created or changed
      const mine =
        row.createdBy === userId || row.editedByIds?.includes(userId ?? "");
      if (canApprove && (isSuperAdmin || !mine))
        list.push(["approve", "Approve"]);
      if (canApprove) list.push(["reject", "Reject"]);
      if (canEdit && !row.reversalOf) list.push(["edit", "Edit"]);
      if (canDelete) list.push(["delete", "Delete"]);
    } else if (
      row.approvalStatus === "APPROVED" &&
      canEdit &&
      !row.reversalOf &&
      !rows.some(
        (r) => r.reversalOf === row.id && r.approvalStatus !== "REJECTED",
      )
    )
      list.push(["reverse", "Reverse"]);
    return (
      <div className="flex justify-end gap-2 whitespace-nowrap">
        {list.map(([action, label]) => (
          <button
            key={action}
            type="button"
            aria-label={`${label} ${title(row)}`}
            onClick={() =>
              action === "edit"
                ? setEditing({ row })
                : setConfirming({ action, row })
            }
            className="text-caption font-medium text-primary hover:underline"
          >
            {label}
          </button>
        ))}
      </div>
    );
  };

  const columns: Column[] = [
    {
      key: "description",
      header: "Entry",
      render: (r: Transaction) => (
        <div className="min-w-0">
          <span className="block text-body-sm text-ink">{title(r)}</span>
          <span className="block text-caption text-ink-muted">
            {r.category} · {formatDay(r.date)}
          </span>
        </div>
      ),
    },
    {
      key: "amount",
      header: "Amount",
      render: (r: Transaction) => (
        <span className="text-body-sm font-medium tabular-nums text-ink whitespace-nowrap">
          {r.type === "INCOME" ? "+" : "−"}
          {money(r.amount)}
        </span>
      ),
    },
    {
      key: "approvalStatus",
      header: "Status",
      render: (r: Transaction) => (
        <Badge variant={TONE[r.approvalStatus]}>
          {r.approvalStatus.toLowerCase()}
        </Badge>
      ),
    },
    { key: "actions", header: "", render: actions },
  ];

  const inChosen = (r: Transaction) => term === null || inTerm(r.date, term);
  const shown = rows.filter(
    (r) => inChosen(r) && (!status || r.approvalStatus === status),
  );
  const spentInTerm =
    rows
      .filter(
        (r) =>
          inChosen(r) &&
          r.type === "EXPENSE" &&
          r.approvalStatus === "APPROVED",
      )
      .reduce((sum, r) => sum + Math.round(r.amount * 100), 0) / 100;

  return (
    <div className="space-y-4">
      <PageHeader
        title="Finance"
        actions={
          societyId && canCreate ? (
            <Button size="sm" onClick={() => setEditing({ row: null })}>
              <Plus size={14} /> New entry
            </Button>
          ) : undefined
        }
      />

      {!canView ? (
        <EmptyState
          icon={<Wallet size={20} />}
          title="No access"
          description="Your position does not include finance in this unit."
        />
      ) : !societyId ? (
        <EmptyState
          icon={<Wallet size={20} />}
          title="Pick a unit"
          description="Choose a society in the sidebar to see its finance."
        />
      ) : query.isLoading ? (
        <LoadingSpinner />
      ) : query.isError ? (
        <EmptyState
          title="Could not load finance"
          description={extractServerError(query.error, "Please try again.")}
          action={
            <Button
              size="sm"
              variant="secondary"
              onClick={() => void query.refetch()}
            >
              Retry
            </Button>
          }
        />
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            <StatTile label="Income" value={money(income)} />
            <StatTile label="Expenses" value={money(expense)} />
            <StatTile
              label="Balance"
              value={money(Math.round((income - expense) * 100) / 100)}
            />
          </div>
          <p className="text-caption text-ink-muted">Approved entries only.</p>
          <div className="max-w-48">
            <Select
              aria-label="Filter by status"
              value={status}
              onChange={(e) => setStatus(e.target.value)}
            >
              <option value="">All statuses</option>
              <option value="PENDING">Pending</option>
              <option value="APPROVED">Approved</option>
              <option value="REJECTED">Rejected</option>
            </Select>
          </div>
          {term !== null && (
            <FilterNote onClear={() => setParams({})}>
              Term {termLabel(term)} · approved expense {money(spentInTerm)}
            </FilterNote>
          )}
          <DataTable
            columns={columns}
            data={shown}
            emptyState={<EmptyState title="No entries yet" />}
          />
        </>
      )}

      {editing && (
        <TransactionModal
          initial={editing.row}
          onClose={() => setEditing(null)}
          onSave={onSave}
        />
      )}
      <ConfirmModal
        isOpen={!!confirming}
        onClose={() => setConfirming(null)}
        onConfirm={onConfirm}
        loading={act.isPending}
        variant={confirming?.action === "approve" ? "primary" : "danger"}
        title={`${confirming ? CONFIRM[confirming.action][0] : ""} entry`}
        description={
          confirming
            ? `${title(confirming.row)}, ${money(confirming.row.amount)}. ${CONFIRM[confirming.action][1]}`
            : ""
        }
        confirmLabel={confirming ? CONFIRM[confirming.action][0] : "Confirm"}
      />
    </div>
  );
}
