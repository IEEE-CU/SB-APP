import { useState } from "react";
import { Button, Input, Modal } from "@/components/ui";

export interface NewPoll {
  question: string;
  options: string[];
}

interface CreatePollModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** Posts the poll. A rejection keeps the dialog open with what was typed. */
  onCreate: (poll: NewPoll) => Promise<void>;
}

export default function CreatePollModal({
  isOpen,
  onClose,
  onCreate,
}: CreatePollModalProps) {
  const [question, setQuestion] = useState("");
  const [options, setOptions] = useState(["", ""]);
  const [saving, setSaving] = useState(false);
  const filled = options.map((o) => o.trim()).filter(Boolean);
  const ready = Boolean(question.trim()) && filled.length >= 2;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ready || saving) return;
    setSaving(true);
    try {
      await onCreate({ question: question.trim(), options: filled });
      setQuestion("");
      setOptions(["", ""]);
      onClose();
    } catch {
      // the caller has shown why
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={() => !saving && onClose()}
      title="Create poll"
    >
      <form onSubmit={submit} inert={saving} className="space-y-3">
        <Input
          id="poll-question"
          label="Question *"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder="What is your question?"
          required
        />
        <div className="space-y-2">
          <span className="text-caption font-medium text-ink-secondary block">
            Options
          </span>
          {options.map((option, index) => (
            <Input
              key={index}
              aria-label={`Option ${index + 1}`}
              value={option}
              onChange={(e) =>
                setOptions(
                  options.map((o, i) => (i === index ? e.target.value : o)),
                )
              }
              placeholder={`Option ${index + 1}`}
            />
          ))}
          {options.length < 10 && (
            <button
              type="button"
              onClick={() => setOptions([...options, ""])}
              className="text-caption text-primary font-medium hover:underline"
            >
              + Add option
            </button>
          )}
        </div>
        <div className="flex justify-end gap-2 pt-2 border-t border-hairline">
          <Button type="button" variant="secondary" size="sm" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" size="sm" loading={saving} disabled={!ready}>
            Create poll
          </Button>
        </div>
      </form>
    </Modal>
  );
}
