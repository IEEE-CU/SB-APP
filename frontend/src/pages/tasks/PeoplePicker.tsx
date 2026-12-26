import { X } from "lucide-react";
import { Select } from "@/components/ui";
import type { Person } from "@/services/tasks";

/** Chosen people as removable chips, plus a drop-down to add another. */
export function PeoplePicker({
  label,
  people,
  selected,
  onChange,
  names = [],
  disabled,
}: {
  label: string;
  people: Person[];
  selected: string[];
  onChange: (ids: string[]) => void;
  /** Names of chosen people who are no longer among `people`. */
  names?: Person[];
  disabled?: boolean;
}) {
  const nameOf = (id: string) =>
    [...people, ...names].find((p) => p.id === id)?.name ?? "Unknown";
  const rest = people.filter((p) => !selected.includes(p.id));
  return (
    <div className="space-y-1.5">
      <span className="block text-caption font-medium text-ink-secondary">
        {label}
      </span>
      {selected.length > 0 && (
        <ul className="flex flex-wrap gap-1.5">
          {selected.map((id) => (
            <li
              key={id}
              className="inline-flex items-center gap-1 rounded-md border border-hairline px-2 py-0.5 text-caption text-ink"
            >
              {nameOf(id)}
              {!disabled && (
                <button
                  type="button"
                  aria-label={`Remove ${nameOf(id)}`}
                  onClick={() => onChange(selected.filter((s) => s !== id))}
                  className="text-ink-muted hover:text-ink"
                >
                  <X size={11} />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {!disabled && rest.length > 0 && (
        <Select
          aria-label={`Add to ${label.toLowerCase()}`}
          value=""
          onChange={(e) => {
            if (e.target.value) onChange([...selected, e.target.value]);
          }}
        >
          <option value="">Add…</option>
          {rest.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </Select>
      )}
    </div>
  );
}
