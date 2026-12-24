import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Plus, Users } from "lucide-react";
import toast from "react-hot-toast";
import {
  Button,
  ConfirmModal,
  EmptyState,
  Input,
  LoadingSpinner,
  Modal,
} from "@/components/ui";
import { extractServerError } from "@/lib/format";
import { queryKey } from "@/lib/queryClient";
import { useScope } from "@/queries/useScope";
import { useWrite } from "@/queries/useWrite";
import { societyService, type RosterKind } from "@/services/societies";

export type RosterRow = Record<string, string | number> & {
  id?: string;
  _id?: string;
};

interface Field {
  name: string;
  label: string;
  type?: string;
  optional?: boolean;
}

const KINDS = {
  "office-bearers": {
    title: "Office bearers",
    one: "office bearer",
    editable: true,
    fields: [
      { name: "name", label: "Name" },
      { name: "position", label: "Position" },
      { name: "email", label: "Email", type: "email" },
      { name: "phone", label: "Phone", optional: true },
      { name: "termYear", label: "Term year", type: "number" },
    ] as Field[],
    detail: (r: RosterRow) => [r.position, r.email, r.phone, r.termYear],
  },
  members: {
    title: "Members",
    one: "member",
    // the server has no edit for a single member
    editable: false,
    fields: [
      { name: "name", label: "Name" },
      { name: "ieeeId", label: "IEEE ID" },
      { name: "grade", label: "Grade" },
      { name: "email", label: "Email", type: "email" },
      { name: "contactNumber", label: "Phone", optional: true },
    ] as Field[],
    detail: (r: RosterRow) => [r.ieeeId, r.grade, r.email, r.contactNumber],
  },
};

function RosterModal({
  title,
  fields,
  initial,
  onClose,
  onSave,
}: {
  title: string;
  fields: Field[];
  initial: RosterRow | null;
  onClose: () => void;
  onSave: (values: Record<string, string>) => Promise<void>;
}) {
  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      fields.map((f) => [
        f.name,
        String(
          initial?.[f.name] ??
            (f.name === "termYear" ? new Date().getFullYear() : ""),
        ),
      ]),
    ),
  );
  const [saving, setSaving] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    try {
      await onSave(values);
      onClose();
    } catch {
      // the caller has shown why
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal isOpen onClose={() => !saving && onClose()} title={title}>
      <form onSubmit={submit} inert={saving} className="space-y-3">
        {fields.map((f) => (
          <Input
            key={f.name}
            id={`roster-${f.name}`}
            type={f.type ?? "text"}
            label={f.optional ? f.label : `${f.label} *`}
            value={values[f.name]}
            maxLength={200}
            required={!f.optional}
            onChange={(e) =>
              setValues((v) => ({ ...v, [f.name]: e.target.value }))
            }
          />
        ))}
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

/** One of a society's two rosters, with the actions the caller's access allows. */
export default function RosterPanel({
  societyId,
  kind,
  canCreate,
  canEdit,
  canDelete,
}: {
  societyId: string;
  kind: RosterKind;
  canCreate: boolean;
  canEdit: boolean;
  canDelete: boolean;
}) {
  const config = KINDS[kind];
  const { scope, enabled } = useScope();
  const query = useQuery({
    queryKey: queryKey("societies", scope, "roster", societyId, kind),
    queryFn: ({ signal }) =>
      societyService
        .getRoster(societyId, kind, signal)
        .then((r) => r.data?.data ?? []),
    enabled: enabled,
  });
  const rows: RosterRow[] = query.data ?? [];
  const [editing, setEditing] = useState<{ row: RosterRow | null } | null>(
    null,
  );
  const [removing, setRemoving] = useState<RosterRow | null>(null);

  const save = useWrite("societies", async (values: Record<string, string>) => {
    const id = editing?.row?.id ?? editing?.row?._id;
    if (id) await societyService.updateRosterEntry(societyId, kind, id, values);
    else await societyService.addRosterEntry(societyId, kind, values);
  });
  const remove = useWrite("societies", async (row: RosterRow) => {
    await societyService.removeRosterEntry(
      societyId,
      kind,
      (row.id ?? row._id)!,
    );
  });

  const onSave = async (values: Record<string, string>) => {
    try {
      await save.mutateAsync(values);
      toast.success("Saved");
    } catch (err) {
      toast.error(extractServerError(err, "Could not save"));
      throw err;
    }
  };

  const onRemove = async () => {
    try {
      await remove.mutateAsync(removing!);
      toast.success("Removed");
    } catch (err) {
      toast.error(extractServerError(err, "Could not remove"));
    } finally {
      setRemoving(null);
    }
  };

  const link = "text-caption font-medium text-primary hover:underline";

  return (
    <section className="border border-hairline rounded-md bg-surface p-5">
      <div className="flex items-center justify-between gap-2 mb-3">
        <h2 className="text-section text-ink">{config.title}</h2>
        {canCreate && (
          <Button size="sm" onClick={() => setEditing({ row: null })}>
            <Plus size={14} /> Add {config.one}
          </Button>
        )}
      </div>

      {query.isLoading ? (
        <LoadingSpinner />
      ) : query.isError ? (
        <EmptyState
          title={`Could not load ${config.title.toLowerCase()}`}
          description={extractServerError(query.error, "Please try again.")}
        />
      ) : !rows.length ? (
        <EmptyState
          className="border-0 py-6"
          icon={<Users size={20} />}
          title={`No ${config.title.toLowerCase()} listed`}
        />
      ) : (
        <ul className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {rows.map((row) => (
            <li
              key={row.id ?? row._id}
              className="p-3.5 rounded-md border border-hairline bg-canvas-soft min-w-0"
            >
              <p className="text-body-sm font-medium text-ink truncate">
                {row.name}
              </p>
              <p className="text-caption text-ink-muted break-words">
                {config.detail(row).filter(Boolean).join(" · ")}
              </p>
              <div className="flex gap-3 mt-1">
                {config.editable && canEdit && (
                  <button
                    type="button"
                    className={link}
                    aria-label={`Edit ${row.name}`}
                    onClick={() => setEditing({ row })}
                  >
                    Edit
                  </button>
                )}
                {canDelete && (
                  <button
                    type="button"
                    className={link}
                    aria-label={`Remove ${row.name}`}
                    onClick={() => setRemoving(row)}
                  >
                    Remove
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}

      {editing && (
        <RosterModal
          title={`${editing.row ? "Edit" : "Add"} ${config.one}`}
          fields={config.fields}
          initial={editing.row}
          onClose={() => setEditing(null)}
          onSave={onSave}
        />
      )}
      <ConfirmModal
        isOpen={!!removing}
        onClose={() => setRemoving(null)}
        onConfirm={onRemove}
        loading={remove.isPending}
        title={`Remove ${config.one}`}
        description={`${removing?.name ?? ""} is removed from this society's list.`}
        confirmLabel="Remove"
      />
    </section>
  );
}
