import { useState, type FormEvent } from "react";
import toast from "react-hot-toast";
import {
  Button,
  ConfirmModal,
  Input,
  LoadingSpinner,
  Select,
  Textarea,
} from "@/components/ui";
import ListError from "@/components/ui/ListError";
import { extractServerError } from "@/lib/format";
import { useHandover, useSocietyTerms } from "@/queries/lists";
import { useWrite } from "@/queries/useWrite";
import {
  societyService,
  type HandoverPreview,
  type HandoverRequest,
} from "@/services/societies";

const CHECKLIST = [
  ["reportsSubmitted", "Reports submitted"],
  ["balanceReconciled", "Balance reconciled"],
  ["assetsTransferred", "Assets handed over"],
] as const;

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** The checklist of the term that is ending. Ticking saves at once. */
function Checklist({
  societyId,
  term,
}: {
  societyId: string;
  term: NonNullable<HandoverPreview["term"]>;
}) {
  const terms = useSocietyTerms(societyId);
  const row = terms.data?.data?.find(
    (t: { id?: string; _id?: string }) => (t.id || t._id) === term.id,
  );
  // what was ticked here shows at once, until a reread made after the save replaces it
  const [mine, setMine] = useState<
    Record<string, { checked: boolean; savedAt?: number }>
  >({});
  const tick = useWrite(
    "handover",
    async ({ key, checked }: { key: string; checked: boolean }) => {
      await societyService.updateHandoverChecklist(societyId, term.id, {
        [key]: checked,
      });
      setMine((all) => ({ ...all, [key]: { checked, savedAt: Date.now() } }));
    },
  );
  // a box waits for its own save, or two saves of it could land in the wrong order
  const [saving, setSaving] = useState<Record<string, boolean>>({});

  const save = async (key: string, checked: boolean) => {
    setMine((all) => ({ ...all, [key]: { checked } }));
    setSaving((all) => ({ ...all, [key]: true }));
    try {
      await tick.mutateAsync({ key, checked });
    } catch (error) {
      setMine(({ [key]: _failed, ...rest }) => rest);
      toast.error(extractServerError(error, "Could not save the checklist"));
    } finally {
      setSaving(({ [key]: _done, ...rest }) => rest);
    }
  };

  return (
    <fieldset className="border border-hairline rounded-md bg-surface p-5 flex flex-col gap-2">
      <legend className="sr-only">Checklist</legend>
      <h3 className="text-section text-ink">
        Before {term.academicYear} closes
      </h3>
      {terms.isError && (
        <ListError
          message={extractServerError(
            terms.error,
            "Could not load the checklist",
          )}
          onRetry={() => terms.refetch()}
        />
      )}
      {CHECKLIST.map(([key, label]) => {
        const local = mine[key];
        const newer =
          local &&
          (local.savedAt === undefined || terms.dataUpdatedAt < local.savedAt);
        return (
          <label key={key} className="flex items-center gap-2 text-body-sm">
            <input
              type="checkbox"
              checked={
                newer ? local.checked : Boolean(row?.handoverChecklist?.[key])
              }
              disabled={!row || saving[key]}
              onChange={(e) => save(key, e.target.checked)}
            />
            <span className="text-ink">{label}</span>
          </label>
        );
      })}
    </fieldset>
  );
}

function HandoverForm({
  societyId,
  data,
  stale,
}: {
  societyId: string;
  data: HandoverPreview;
  /** the last reread failed, so who holds what may no longer be true */
  stale: boolean;
}) {
  const [academicYear, setAcademicYear] = useState(data.nextAcademicYear);
  const [budget, setBudget] = useState(String(data.budget ?? ""));
  const [chosen, setChosen] = useState<Record<string, string>>({});
  const [notes, setNotes] = useState("");
  const [keepAsMembers, setKeepAsMembers] = useState(true);
  const [acceptIncomplete, setAcceptIncomplete] = useState(false);
  const [pending, setPending] = useState<HandoverRequest | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const run = useWrite("handover", (request: HandoverRequest) =>
    societyService.handOver(societyId, request),
  );

  const officers = Object.entries(chosen)
    .filter(([, userId]) => userId)
    .map(([role, userId]) => ({ role, userId }));
  const stays = (o: HandoverPreview["officers"][number]) =>
    !o.pending && !o.lapsed && chosen[o.role] === o.userId;
  const ending = data.officers.filter((o) => !stays(o));
  const open = data.term && !data.term.checklistDone;

  const review = (e: FormEvent) => {
    e.preventDefault();
    if (!chosen.society_chair) {
      setFormError("Choose the incoming chair");
      return;
    }
    if (new Set(officers.map((o) => o.userId)).size !== officers.length) {
      setFormError("Each person can take one position");
      return;
    }
    setFormError(null);
    setPending({
      academicYear: academicYear.trim(),
      officers,
      notes: notes.trim(),
      ...(data.budget === undefined ? {} : { budget: budget.trim() }),
      keepAsMembers,
      acceptIncomplete,
    });
  };

  const confirm = async () => {
    if (!pending || stale) return;
    try {
      const res = await run.mutateAsync(pending);
      const done = res.data.data!;
      toast.success(
        `${done.academicYear}: ${done.started} appointed, ${done.ended} ended, ${plural(done.movedTasks, "task")} moved`,
      );
      setChosen({});
      setNotes("");
      setAcceptIncomplete(false);
    } catch (error) {
      setFormError(extractServerError(error, "The handover did not happen"));
    } finally {
      setPending(null);
    }
  };

  return (
    <form
      onSubmit={review}
      aria-label="New term"
      className="border border-hairline rounded-md bg-surface p-5 flex flex-col gap-4"
    >
      <h3 className="text-section text-ink">New term</h3>
      <div className="grid gap-3 sm:grid-cols-2">
        <Input
          id="handover-year"
          label="Academic year"
          value={academicYear}
          onChange={(e) => setAcademicYear(e.target.value)}
          placeholder="2026-2027"
          required
        />
        {data.budget !== undefined && (
          <Input
            id="handover-budget"
            label="Allocated budget (₹)"
            type="number"
            min="0"
            step="0.01"
            value={budget}
            onChange={(e) => setBudget(e.target.value)}
          />
        )}
      </div>

      <div className="flex flex-col gap-3">
        {data.positions.map(({ role, position }) => {
          const now = data.officers.filter((o) => o.role === role);
          return (
            <div key={role} className="grid gap-1 sm:grid-cols-2 sm:gap-3">
              <div className="text-body-sm min-w-0">
                <p className="text-ink font-medium">{position}</p>
                <p className="text-ink-muted break-words">
                  {now.length
                    ? now
                        .map(
                          (o) =>
                            `${o.name}${o.pending ? " (awaiting approval)" : ""}${o.lapsed ? " (not currently active)" : ""} · ${plural(o.openTasks, "open task")}`,
                        )
                        .join(", ")
                    : "Vacant"}
                </p>
              </div>
              <Select
                id={`handover-${role}`}
                aria-label={`Incoming ${position}`}
                value={chosen[role] || ""}
                onChange={(e) =>
                  setChosen((c) => ({ ...c, [role]: e.target.value }))
                }
              >
                <option value="">Leave vacant</option>
                {data.candidates.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.email})
                  </option>
                ))}
              </Select>
            </div>
          );
        })}
      </div>

      <Textarea
        id="handover-notes"
        label="Handover notes"
        rows={3}
        maxLength={2000}
        value={notes}
        onChange={(e) => setNotes(e.target.value)}
      />

      <label className="flex items-start gap-2 text-body-sm text-ink">
        <input
          type="checkbox"
          className="mt-1"
          checked={keepAsMembers}
          onChange={(e) => setKeepAsMembers(e.target.checked)}
        />
        Keep outgoing officers as members of the society
      </label>
      {open && (
        <label className="flex items-start gap-2 text-body-sm text-ink">
          <input
            type="checkbox"
            className="mt-1"
            checked={acceptIncomplete}
            onChange={(e) => setAcceptIncomplete(e.target.checked)}
          />
          Hand over although the checklist is not complete
        </label>
      )}

      {formError && (
        <p role="alert" className="text-body-sm text-red-600">
          {formError}
        </p>
      )}
      <div>
        <Button
          type="submit"
          variant="primary"
          loading={run.isPending}
          disabled={stale}
        >
          Review handover
        </Button>
      </div>

      <ConfirmModal
        isOpen={!!pending}
        onClose={() => setPending(null)}
        onConfirm={confirm}
        title={`Hand over for ${pending?.academicYear ?? ""}`}
        description={`${plural(officers.length, "incoming officer")}. ${plural(ending.length, "current position")} will end at once${
          ending.length ? ` (${ending.map((o) => o.name).join(", ")})` : ""
        }. Their open shared tasks move to the incoming officers. There is no single undo.`}
        confirmLabel="Hand over"
        variant="danger"
        loading={run.isPending}
      />
    </form>
  );
}

/** Officer handover at the end of a term, for the unit's faculty advisor or the super admin. */
export default function HandoverPanel({ societyId }: { societyId: string }) {
  const handover = useHandover(societyId);
  const data = handover.data?.data;

  if (handover.isLoading) return <LoadingSpinner />;
  if (!data)
    return (
      <ListError
        message={extractServerError(handover.error, "Failed to load")}
        onRetry={() => handover.refetch()}
      />
    );

  return (
    <div className="flex flex-col gap-4">
      {/* the form stays mounted, so what was filled in is not lost */}
      {handover.isError && (
        <ListError
          message={extractServerError(
            handover.error,
            "Could not refresh who holds what",
          )}
          onRetry={() => handover.refetch()}
        />
      )}
      {data.term && (
        <Checklist
          key={`checklist-${data.term.id}`}
          societyId={societyId}
          term={data.term}
        />
      )}
      {/* a new term starts the form afresh, with the year after it */}
      <HandoverForm
        key={`form-${data.term?.id ?? "first"}`}
        societyId={societyId}
        data={data}
        stale={handover.isError}
      />
    </div>
  );
}
