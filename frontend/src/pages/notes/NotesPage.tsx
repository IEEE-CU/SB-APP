import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { ArrowLeft, Lock, NotebookPen, Plus } from "lucide-react";
import { useUnsaved } from "@/lib/unsaved";
import toast from "react-hot-toast";
import { NoteEditor, type NoteSave } from "@/components/canvas/NoteEditor";
import {
  Button,
  ConfirmModal,
  EmptyState,
  LoadingSpinner,
  PageHeader,
} from "@/components/ui";
import { sanitizeHtml } from "@/components/ui/RichTextEditor";
import { usePermissions } from "@/hooks/usePermissions";
import { extractServerError } from "@/lib/format";
import { useNotes } from "@/queries/notes";
import { useWrite } from "@/queries/useWrite";
import { notesService, type Note, type NoteInput } from "@/services/notes";
import { useAuthStore } from "@/store/authStore";
import { useSocietyStore } from "@/store/societyStore";

const authorOf = (note: Note) =>
  typeof note.authorId === "string"
    ? { id: note.authorId, name: "" }
    : note.authorId;

/** Meeting notes of the unit picked in the sidebar. */
export default function NotesPage() {
  const societyId = useSocietyStore((s) => s.activeSocietyId);
  const userId = useAuthStore((s) => s.user?.id);
  const { hasAccess, isSuperAdmin } = usePermissions();
  const canCreate = hasAccess("community_hub", "create");
  const canEdit = hasAccess("community_hub", "edit");
  const canDelete = hasAccess("community_hub", "delete");

  const { data, isLoading, isError, refetch } = useNotes(societyId);
  const notes = data ?? [];
  const [openId, setOpenId] = useState<string | "new" | null>(null);
  const [dirty, setDirty] = useState(false);
  useUnsaved(dirty);
  const [leavingTo, setLeavingTo] = useState<{ id: typeof openId } | null>(
    null,
  );
  const [deleting, setDeleting] = useState(false);
  // bumped to throw a discarded draft away when the same editor is opened again
  const [draft, setDraft] = useState(0);
  const note = notes.find((n) => n.id === openId);

  // Another unit's notes must not stay open.
  useEffect(() => {
    setOpenId(null);
    setDirty(false);
  }, [societyId]);

  const save = useWrite("notes", (input: NoteSave) =>
    note
      ? notesService.update(societyId!, note.id, input)
      : notesService.create(societyId!, input as NoteInput),
  );
  const remove = useWrite("notes", (id: string) =>
    notesService.remove(societyId!, id),
  );

  const open = (id: typeof openId) => {
    // not while saving: the answer would replace whatever was opened meanwhile
    if (save.isPending || (id === openId && id !== "new")) return;
    if (dirty) return setLeavingTo({ id });
    setOpenId(id);
  };

  // a link to one note (from search) opens it, asking first if a draft is open
  const [params, setParams] = useSearchParams();
  const wanted = params.get("note");
  const found = !!wanted && notes.some((n) => n.id === wanted);
  useEffect(() => {
    // a save in flight blocks opening: keep the link until it is done
    if (!found || save.isPending) return;
    open(wanted);
    setParams({}, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [found, wanted, save.isPending]);

  const onSave = async (input: NoteSave) => {
    try {
      const res = await save.mutateAsync(input);
      setOpenId(res.data.data.id);
      toast.success("Note saved");
    } catch (err) {
      toast.error(extractServerError(err, "Could not save the note"));
      throw err;
    }
  };

  const onDelete = async () => {
    if (!note) return;
    try {
      await remove.mutateAsync(note.id);
      setOpenId(null);
      setDirty(false);
      toast.success("Note deleted");
    } catch (err) {
      toast.error(extractServerError(err, "Could not delete the note"));
    } finally {
      setDeleting(false);
    }
  };

  const editorShown = openId === "new" || (note && canEdit);

  return (
    <div className="space-y-4">
      <PageHeader
        title="Meeting notes"
        actions={
          societyId && canCreate ? (
            <Button size="sm" onClick={() => open("new")}>
              <Plus size={14} /> New note
            </Button>
          ) : undefined
        }
      />

      {!societyId ? (
        <EmptyState
          icon={<NotebookPen size={20} />}
          title="Pick a unit"
          description="Choose a society in the sidebar to see its notes."
        />
      ) : isLoading ? (
        <LoadingSpinner />
      ) : isError && !data ? (
        // a failed refresh keeps the list, and with it what is being typed
        <EmptyState
          title="Could not load notes"
          action={
            <Button
              size="sm"
              variant="secondary"
              onClick={() => void refetch()}
            >
              Retry
            </Button>
          }
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-[280px_1fr]">
          <ul
            className={`border border-hairline rounded-md bg-surface divide-y divide-hairline self-start ${openId ? "hidden md:block" : ""}`}
          >
            {notes.length === 0 && (
              <li className="px-3 py-4 text-body-sm text-ink-muted">
                No notes yet.
              </li>
            )}
            {notes.map((n) => (
              <li key={n.id}>
                <button
                  type="button"
                  onClick={() => open(n.id)}
                  aria-current={n.id === openId}
                  className={`w-full text-left px-3 py-2 hover:bg-surface-hover ${n.id === openId ? "bg-primary-soft" : ""}`}
                >
                  <span className="flex items-center gap-1.5 text-body-sm font-medium text-ink">
                    {!n.isPublic && <Lock size={12} aria-label="Private" />}
                    <span className="truncate">{n.title}</span>
                  </span>
                  <span className="block text-caption text-ink-muted">
                    {authorOf(n).name} ·{" "}
                    {new Date(n.updatedAt).toLocaleDateString()}
                  </span>
                </button>
              </li>
            ))}
          </ul>

          <section
            className={`border border-hairline rounded-md bg-surface p-4 min-w-0 ${openId ? "" : "hidden md:block"}`}
          >
            {openId && (
              <button
                type="button"
                onClick={() => open(null)}
                className="md:hidden mb-3 flex items-center gap-1 text-caption text-primary font-medium"
              >
                <ArrowLeft size={12} /> All notes
              </button>
            )}
            {editorShown ? (
              <NoteEditor
                // a new note keeps its editor until it has an id
                key={`${openId}-${draft}`}
                isNew={!note}
                initial={{
                  title: note?.title ?? "",
                  content: note?.content ?? "",
                  isPublic: note?.isPublic ?? true,
                }}
                canChangeVisibility={
                  !note || isSuperAdmin || authorOf(note).id === userId
                }
                onDirty={setDirty}
                onSave={onSave}
                onDelete={
                  note && canDelete ? () => setDeleting(true) : undefined
                }
              />
            ) : note ? (
              <article>
                <h2 className="text-section text-ink mb-2">{note.title}</h2>
                {canDelete && (
                  <Button
                    variant="danger"
                    size="sm"
                    className="mb-3"
                    onClick={() => setDeleting(true)}
                  >
                    Delete
                  </Button>
                )}
                <div
                  className="prose prose-sm max-w-none dark:prose-invert text-ink"
                  dangerouslySetInnerHTML={{
                    __html: sanitizeHtml(note.content),
                  }}
                />
              </article>
            ) : (
              <p className="text-body-sm text-ink-muted">
                Select a note to read it.
              </p>
            )}
          </section>
        </div>
      )}

      <ConfirmModal
        isOpen={deleting}
        onClose={() => setDeleting(false)}
        onConfirm={onDelete}
        loading={remove.isPending}
        title="Delete note"
        description={`Delete "${note?.title}"? This cannot be undone.`}
        confirmLabel="Delete"
      />
      <ConfirmModal
        isOpen={!!leavingTo}
        onClose={() => setLeavingTo(null)}
        onConfirm={() => {
          setDirty(false);
          setDraft((d) => d + 1);
          setOpenId(leavingTo!.id);
          setLeavingTo(null);
        }}
        title="Discard changes"
        description="This note has changes that are not saved."
        confirmLabel="Discard"
      />
    </div>
  );
}
