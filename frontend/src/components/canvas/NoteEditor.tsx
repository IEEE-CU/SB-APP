import { useState } from "react";
import { Button, Input, RichTextEditor } from "@/components/ui";
import type { NoteInput } from "@/services/notes";

export type NoteSave = Omit<NoteInput, "isPublic"> & { isPublic?: boolean };

interface NoteEditorProps {
  isNew: boolean;
  initial: NoteInput;
  /** Only the author or an administrator may change who can read a note. */
  canChangeVisibility: boolean;
  onDirty: (dirty: boolean) => void;
  /** `isPublic` is present only for a new note or when the box was ticked here. */
  onSave: (note: NoteSave) => Promise<void>;
  onDelete?: () => void;
}

export function NoteEditor({
  isNew,
  initial,
  canChangeVisibility,
  onDirty,
  onSave,
  onDelete,
}: NoteEditorProps) {
  const [note, setNote] = useState({
    title: initial.title,
    content: initial.content,
  });
  // Unset until the box is ticked, so the box follows the stored note and a save cannot
  // put back a visibility that was changed elsewhere in the meantime.
  const [visibility, setVisibility] = useState<boolean>();
  const isPublic = visibility ?? initial.isPublic;
  const [saving, setSaving] = useState(false);

  const change = (part: Partial<typeof note>) => {
    setNote((current) => ({ ...current, ...part }));
    onDirty(true);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!note.title.trim() || saving) return;
    setSaving(true);
    try {
      await onSave({
        ...note,
        title: note.title.trim(),
        ...((isNew || visibility !== undefined) && { isPublic }),
      });
      setVisibility(undefined);
      onDirty(false);
    } catch {
      // the caller has shown why; what was typed stays
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={submit} inert={saving} className="space-y-3">
      <Input
        id="note-title"
        label="Title *"
        value={note.title}
        onChange={(e) => change({ title: e.target.value })}
        required
      />
      <RichTextEditor
        label="Notes"
        value={note.content}
        onChange={(content) => content !== note.content && change({ content })}
        placeholder="Agenda, decisions, action items..."
      />
      {canChangeVisibility && (
        <label className="flex items-center gap-2 text-body-sm text-ink">
          <input
            type="checkbox"
            checked={!isPublic}
            onChange={(e) => {
              setVisibility(!e.target.checked);
              onDirty(true);
            }}
          />
          Private (only you and administrators can read it)
        </label>
      )}
      <div className="flex justify-between gap-2">
        {onDelete ? (
          <Button type="button" variant="danger" size="sm" onClick={onDelete}>
            Delete
          </Button>
        ) : (
          <span />
        )}
        <Button
          type="submit"
          size="sm"
          loading={saving}
          disabled={!note.title.trim()}
        >
          Save note
        </Button>
      </div>
    </form>
  );
}
