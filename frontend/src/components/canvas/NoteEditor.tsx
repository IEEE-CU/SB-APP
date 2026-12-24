import { useState } from "react";
import { Button, Input, RichTextEditor } from "@/components/ui";
import type { NoteInput } from "@/services/notes";

interface NoteEditorProps {
  initial: NoteInput;
  /** Only the author or an administrator may change who can read a note. */
  canChangeVisibility: boolean;
  onDirty: (dirty: boolean) => void;
  onSave: (note: NoteInput) => Promise<void>;
  onDelete?: () => void;
}

export function NoteEditor({
  initial,
  canChangeVisibility,
  onDirty,
  onSave,
  onDelete,
}: NoteEditorProps) {
  const [note, setNote] = useState(initial);
  const [saving, setSaving] = useState(false);

  const change = (part: Partial<NoteInput>) => {
    setNote((current) => ({ ...current, ...part }));
    onDirty(true);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!note.title.trim() || saving) return;
    setSaving(true);
    try {
      await onSave({ ...note, title: note.title.trim() });
      onDirty(false);
    } catch {
      // the caller has shown why; what was typed stays
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-3">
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
            checked={!note.isPublic}
            onChange={(e) => change({ isPublic: !e.target.checked })}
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
