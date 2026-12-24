import { useEffect, useState } from "react";
import DOMPurify from "dompurify";
import { ArrowLeft, Lock, NotebookPen, Plus } from "lucide-react";
import toast from "react-hot-toast";
import { NoteEditor } from "@/components/canvas/NoteEditor";
import {
  Button,
  ConfirmModal,
  EmptyState,
  LoadingSpinner,
  PageHeader,
} from "@/components/ui";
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

  const { data: notes = [], isLoading, isError, refetch } = useNotes(societyId);
  const [openId, setOpenId] = useState<string | "new" | null>(null);
  const [dirty, setDirty] = useState(false);
  const [leavingTo, setLeavingTo] = useState<{ id: typeof openId } | null>(
    null,
  );
  const [deleting, setDeleting] = useState(false);
  const note = notes.find((n) => n.id === openId);

  // Another unit's notes must not stay open.
  useEffect(() => {
    setOpenId(null);
    setDirty(false);
  }, [societyId]);

  const save = useWrite("notes", (input: NoteInput) => {
    if (!note) return notesService.create(societyId!, input);
    // Visibility is sent only when changed: someone else may not set it.
    const { isPublic, ...text } = input;
    return notesService.update(
      societyId!,
      note.id,
      isPublic === note.isPublic ? text : input,
    );
  });
  const remove = useWrite("notes", (id: string) =>
    notesService.remove(societyId!, id),
  );

  const open = (id: typeof openId) => {
    if (dirty) return setLeavingTo({ id });
    setOpenId(id);
  };

  const onSave = async (input: NoteInput) => {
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
      ) : isError ? (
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
                key={openId}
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
                <div
                  className="prose prose-sm max-w-none dark:prose-invert text-ink"
                  dangerouslySetInnerHTML={{
                    __html: DOMPurify.sanitize(note.content),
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
