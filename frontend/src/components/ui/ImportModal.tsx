import { useRef, useState } from "react";
import toast from "react-hot-toast";
import api from "@/lib/api";
import { useWrite } from "@/queries/useWrite";
import Button from "./Button";
import Modal from "./Modal";

interface ImportModalProps {
  type: "slack" | "todoist";
  societyId: string;
  onClose: () => void;
}

const SOURCES = {
  slack: {
    title: "Import from Slack",
    resource: "channels",
    hint: "Channels and their messages are added to this unit. Messages are posted under your name.",
    example:
      '{"channels":[{"name":"general"}],"messages":[{"channel":"general","text":"Hello"}]}',
  },
  todoist: {
    title: "Import from Todoist",
    resource: "tasks",
    hint: "Tasks are added to your own task list in this unit.",
    example: '[{"content":"Book the hall","priority":4,"is_completed":false}]',
  },
};

/** The server's list of problems, or its one message. */
const reasons = (err: any): string =>
  err?.response?.data?.errors?.join(" ") ??
  err?.response?.data?.message ??
  "The import failed.";

export default function ImportModal({
  type,
  societyId,
  onClose,
}: ImportModalProps) {
  const source = SOURCES[type];
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);

  const [reading, setReading] = useState(false);
  const latestFile = useRef(0);

  const load = async (file?: File) => {
    if (!file) return;
    const mine = ++latestFile.current;
    setReading(true);
    setText("");
    setError(null);
    try {
      const content = await file.text();
      if (mine === latestFile.current) setText(content);
    } catch {
      if (mine === latestFile.current) setError("Could not read the file.");
    } finally {
      if (mine === latestFile.current) setReading(false);
    }
  };

  const run = useWrite(source.resource, (data: unknown) =>
    api.post(`/societies/${societyId}/importer/${type}`, data, {
      headers: { "x-unit-id": societyId },
    }),
  );

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    let data: unknown;
    try {
      data = JSON.parse(text);
    } catch {
      setError("That is not valid JSON.");
      return;
    }
    // Todoist exports a bare list
    if (type === "todoist" && Array.isArray(data)) data = { tasks: data };
    try {
      const res: any = await run.mutateAsync(data);
      const { importedTasks, importedChannels, importedMessages } = res.data;
      toast.success(
        type === "todoist"
          ? `Imported ${importedTasks} tasks`
          : `Imported ${importedMessages} messages, ${importedChannels} new channels`,
      );
      onClose();
    } catch (err) {
      setError(reasons(err));
    }
  };

  return (
    <Modal isOpen onClose={onClose} title={source.title}>
      <form onSubmit={submit} className="space-y-3">
        <p className="text-body-sm text-ink-secondary">{source.hint}</p>
        <input
          type="file"
          accept=".json,application/json"
          aria-label="JSON file"
          onChange={(e) => void load(e.target.files?.[0])}
          className="block w-full text-caption text-ink-secondary"
        />
        <textarea
          aria-label="JSON data"
          rows={8}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={source.example}
          className="w-full rounded-md bg-surface border border-hairline p-3 text-caption font-mono text-ink focus:outline-none focus:border-primary"
        />
        {error && (
          <p role="alert" className="text-caption text-red-600">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-2 pt-2 border-t border-hairline">
          <Button type="button" variant="secondary" size="sm" onClick={onClose}>
            Cancel
          </Button>
          <Button
            type="submit"
            size="sm"
            loading={run.isPending}
            disabled={reading || !text.trim()}
          >
            Import
          </Button>
        </div>
      </form>
    </Modal>
  );
}
