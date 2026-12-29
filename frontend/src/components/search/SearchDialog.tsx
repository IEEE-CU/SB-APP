import { useEffect, useState, type KeyboardEvent } from "react";
import { useNavigate } from "react-router-dom";
import { Search } from "lucide-react";
import toast from "react-hot-toast";
import { Modal } from "@/components/ui";
import { usePermissions } from "@/hooks/usePermissions";
import { extractServerError } from "@/lib/format";
import { MIN_SEARCH, useSearch } from "@/queries/search";
import { conversationsService } from "@/services/conversations";
import type { SearchResults } from "@/services/search";
import { useAuthStore } from "@/store/authStore";
import { useSocietyStore } from "@/store/societyStore";

interface Item {
  key: string;
  group: string;
  title: string;
  detail: string;
  open: () => Promise<void> | void;
}

const KIND = {
  report: "Report",
  note: "Meeting note",
  announcement: "Announcement",
};

/** Makes the unit the active one, for pages that show one unit at a time. */
async function showUnit(societyId: string) {
  const store = useSocietyStore.getState();
  const unit = store.societies.find((s) => s.id === societyId);
  if (!unit || store.activeSocietyId === societyId) return;
  store.setActiveSociety(unit);
  if (!store.seesAll) await useAuthStore.getState().fetchPermissions();
}

function useItems(data: SearchResults | undefined): Item[] {
  const navigate = useNavigate();
  const { isSuperAdmin } = usePermissions();
  if (!data) return [];
  return [
    ...data.events.map((e) => ({
      key: "event-" + e.id,
      group: "Events",
      title: e.title,
      detail: `${e.unit} · ${new Date(e.date).toLocaleDateString()}`,
      open: () => navigate(`/events/${e.id}`),
    })),
    ...data.tasks.map((t) => ({
      key: "task-" + t.id,
      group: "Tasks",
      title: t.title,
      detail: `${t.unit} · ${t.status}`,
      open: async () => {
        // the task is read under the unit it belongs to
        if (!t.isPrivate) await showUnit(t.societyId);
        navigate(`/my-work?task=${t.id}`);
      },
    })),
    ...data.people.map((p) => ({
      key: "person-" + p.id,
      group: "People",
      title: p.name,
      detail: isSuperAdmin ? p.detail : "Send a message",
      open: async () => {
        if (isSuperAdmin) return navigate(`/admin/users/${p.id}`);
        const res = await conversationsService.createConversation([p.id]);
        navigate(`/community?conversation=${res.data.data.id}`);
      },
    })),
    ...data.documents.map((d) => ({
      key: d.kind + "-" + d.id,
      group: "Documents",
      title: d.title,
      detail: [KIND[d.kind], d.unit].filter(Boolean).join(" · "),
      open: async () => {
        if (d.kind === "report") return navigate(`/reports/${d.id}`);
        if (d.kind === "announcement")
          return navigate(`/announcements/${d.id}`);
        if (d.societyId) await showUnit(d.societyId);
        navigate(`/notes?note=${d.id}`);
      },
    })),
  ];
}

export default function SearchDialog({ onClose }: { onClose: () => void }) {
  const [text, setText] = useState("");
  const [term, setTerm] = useState("");
  const [active, setActive] = useState(0);
  useEffect(() => {
    const timer = setTimeout(() => setTerm(text.trim()), 250);
    return () => clearTimeout(timer);
  }, [text]);
  useEffect(() => setActive(0), [term]);

  const { data, isError } = useSearch(term);
  const long = text.trim().length >= MIN_SEARCH;
  // results of an earlier text must never be opened by Enter
  const current = long && term === text.trim();
  const items = useItems(current ? data : undefined);

  useEffect(() => {
    document
      .getElementById(`search-${active}`)
      ?.scrollIntoView({ block: "nearest" });
  }, [active]);

  const choose = async (item: Item) => {
    try {
      await item.open();
      onClose();
    } catch (err) {
      toast.error(extractServerError(err, "Could not open that"));
    }
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const step = e.key === "ArrowDown" ? 1 : -1;
      if (items.length)
        setActive((i) => (i + step + items.length) % items.length);
    } else if (e.key === "Enter" && items[active]) {
      e.preventDefault();
      void choose(items[active]);
    }
  };

  const message = !long
    ? "Type at least two characters."
    : current && isError
      ? "Search failed. Try again."
      : !current || !data
        ? "Searching…"
        : items.length === 0
          ? "Nothing found."
          : "";

  return (
    <Modal isOpen onClose={onClose} title="Search">
      <label className="flex items-center gap-2 border border-hairline rounded-md px-2.5 mb-2 focus-within:border-primary">
        <Search size={14} className="text-ink-muted flex-shrink-0" />
        <input
          autoFocus
          type="search"
          role="combobox"
          aria-label="Search events, tasks, people and documents"
          aria-expanded={items.length > 0}
          aria-controls="search-results"
          aria-activedescendant={items.length ? `search-${active}` : undefined}
          maxLength={100}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={onKeyDown}
          placeholder="Events, tasks, people, documents"
          className="w-full min-w-0 bg-transparent py-2 text-body-sm text-ink outline-none"
        />
      </label>

      {message && (
        <p role="status" className="px-1 py-2 text-body-sm text-ink-muted">
          {message}
        </p>
      )}
      <ul
        id="search-results"
        role="listbox"
        aria-label="Search results"
        className="max-h-[55vh] overflow-y-auto"
      >
        {items.map((item, i) => (
          <li key={item.key} role="presentation">
            {item.group !== items[i - 1]?.group && (
              <p className="px-2 pt-2 pb-1 text-caption font-medium text-ink-muted">
                {item.group}
              </p>
            )}
            <button
              type="button"
              role="option"
              id={`search-${i}`}
              aria-selected={i === active}
              onMouseMove={() => setActive(i)}
              onClick={() => void choose(item)}
              className={`w-full text-left px-2 py-1.5 rounded-md ${i === active ? "bg-primary-soft" : ""}`}
            >
              <span className="block truncate text-body-sm text-ink">
                {item.title}
              </span>
              <span className="block truncate text-caption text-ink-muted">
                {item.detail}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </Modal>
  );
}
