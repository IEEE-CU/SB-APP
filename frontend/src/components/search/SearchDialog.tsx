import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { useNavigate } from "react-router-dom";
import { Search } from "lucide-react";
import toast from "react-hot-toast";
import { Button, Modal } from "@/components/ui";
import { usePermissions } from "@/hooks/usePermissions";
import { extractServerError } from "@/lib/format";
import {
  addRecent,
  readRecent,
  type Recent,
  type Target,
} from "@/lib/recentSearch";
import { showUnit } from "@/lib/showUnit";
import { hasUnsaved } from "@/lib/unsaved";
import { MIN_SEARCH, useSearch } from "@/queries/search";
import { conversationsService } from "@/services/conversations";
import type { SearchKind, SearchResults } from "@/services/search";
import { useAuthStore } from "@/store/authStore";
import { useSocietyStore } from "@/store/societyStore";

interface Item extends Omit<Recent, "target"> {
  group: string;
  /** The text around the word, when it is not in the title. */
  match?: string;
  target?: Target;
  /** Narrows or lengthens the list instead of leaving it. */
  more?: { type: SearchKind; limit: number };
}

const KIND = {
  report: "Report",
  note: "Meeting note",
  announcement: "Announcement",
};
const GROUPS: Record<SearchKind, string> = {
  events: "Events",
  projects: "Projects",
  tasks: "Tasks",
  messages: "Messages",
  people: "People",
  documents: "Documents",
};
const KINDS = Object.keys(GROUPS) as SearchKind[];
/** How many of one kind a first "see all" asks for, and the most the server gives. */
const STEP = 20;
const MOST = 100;

const day = (value: string) => new Date(value).toLocaleDateString();
const joined = (...parts: (string | undefined)[]) =>
  parts.filter(Boolean).join(" · ");
const sentence = (value: string) =>
  value.charAt(0) + value.slice(1).toLowerCase().replace(/_/g, " ");

function resultsOf(
  data: SearchResults,
  isSuperAdmin: boolean,
): Record<SearchKind, Item[]> {
  return {
    events: data.events.map((e) => ({
      key: "event-" + e.id,
      group: GROUPS.events,
      title: e.title,
      detail: joined(e.unit, day(e.date)),
      match: e.match,
      target: { path: `/events/${e.id}` },
    })),
    projects: data.projects.map((p) => ({
      key: "project-" + p.id,
      group: GROUPS.projects,
      title: p.title,
      detail: joined(p.unit, sentence(p.status)),
      match: p.match,
      target: { path: `/projects/${p.id}` },
    })),
    tasks: data.tasks.map((t) => ({
      key: "task-" + t.id,
      group: GROUPS.tasks,
      title: t.title,
      detail: joined(t.unit, t.status),
      match: t.match,
      // the task is read under the unit it belongs to
      target: {
        path: `/my-work?task=${t.id}`,
        unit: t.isPrivate ? undefined : t.societyId,
      },
    })),
    messages: data.messages.map((m) => ({
      key: "message-" + m.id,
      group: GROUPS.messages,
      // the words of a message are shown, but not kept among the recent ones
      title: m.place.startsWith("#") ? m.place : `Chat with ${m.place}`,
      detail: joined(m.author, day(m.date)),
      match: m.match,
      target: {
        path: m.channelId
          ? `/channels/${m.channelId}`
          : `/community?conversation=${m.conversationId}`,
        unit: m.societyId,
      },
    })),
    people: data.people.map((p) => ({
      key: "person-" + p.id,
      group: GROUPS.people,
      title: p.name,
      detail: isSuperAdmin ? p.detail : "Send a message",
      target: isSuperAdmin
        ? { path: `/admin/users/${p.id}` }
        : { person: p.id },
    })),
    documents: data.documents.map((d) => ({
      key: d.kind + "-" + d.id,
      group: GROUPS.documents,
      title: d.title,
      detail: joined(KIND[d.kind], d.unit),
      match: d.match,
      target:
        d.kind === "note"
          ? { path: `/notes?note=${d.id}`, unit: d.societyId ?? undefined }
          : { path: `/${d.kind}s/${d.id}` },
    })),
  };
}

export default function SearchDialog({ onClose }: { onClose: () => void }) {
  const navigate = useNavigate();
  const { isSuperAdmin } = usePermissions();
  const userId = useAuthStore((s) => s.user?.id);
  const [recent] = useState(() => readRecent(userId));
  const [text, setText] = useState("");
  const [term, setTerm] = useState("");
  const [type, setType] = useState<SearchKind | undefined>();
  const [limit, setLimit] = useState(STEP);
  const [active, setActive] = useState(0);
  useEffect(() => {
    const timer = setTimeout(() => setTerm(text.trim()), 250);
    return () => clearTimeout(timer);
  }, [text]);
  useEffect(() => setActive(0), [term, type]);

  const { data, isError } = useSearch(term, type, type ? limit : undefined);
  const long = text.trim().length >= MIN_SEARCH;
  // results of an earlier text must never be opened by Enter
  const current = long && term === text.trim();

  const show = (next: SearchKind | undefined, size = STEP) => {
    setType(next);
    setLimit(size);
  };

  const items: Item[] = [];
  if (!text.trim())
    items.push(...recent.map((r) => ({ ...r, group: "Recent" })));
  else if (current && data) {
    const found = resultsOf(data, isSuperAdmin);
    for (const kind of type ? [type] : KINDS) {
      items.push(...found[kind]);
      const size = type ? limit + STEP : STEP;
      if (data.more[kind] && size <= MOST)
        items.push({
          key: "more-" + kind,
          group: GROUPS[kind],
          title: type ? "Show more" : `See all ${GROUPS[kind].toLowerCase()}`,
          detail: "",
          more: { type: kind, limit: size },
        });
    }
  }
  // a list that shortened under the cursor still has something selected
  const selected = Math.min(active, items.length - 1);

  useEffect(() => {
    document
      .getElementById(`search-${selected}`)
      ?.scrollIntoView({ block: "nearest" });
  }, [selected]);

  // the result waiting for a yes, because opening it throws unsaved work away
  const [asking, setAsking] = useState<Item | null>(null);
  useEffect(() => setAsking(null), [text]);

  // a later pick, or closing the box, calls off one that is still being opened
  const picks = useRef(0);
  useEffect(() => () => void picks.current++, []);

  const choose = async (item: Item, discard = false) => {
    // before any way out: whatever is picked now, an earlier pick is off
    const pick = ++picks.current;
    if (item.more) return show(item.more.type, item.more.limit);
    const { key, title, detail, target } = item;
    if (!target) return;
    const { activeSocietyId } = useSocietyStore.getState();
    // another note of the same unit is asked about by the notes page itself
    const staysWithEditor =
      target.path?.startsWith("/notes") &&
      (!target.unit || target.unit === activeSocietyId);
    if (!discard && !staysWithEditor && hasUnsaved()) return setAsking(item);
    // nothing is opened or remembered for a session that has ended meanwhile
    const session = useAuthStore.getState().token;
    const ended = () =>
      picks.current !== pick || useAuthStore.getState().token !== session;
    try {
      if (target.unit) await showUnit(target.unit);
      if (ended()) return;
      if (target.person) {
        const res = await conversationsService.createConversation([
          target.person,
        ]);
        if (ended()) return;
        navigate(`/community?conversation=${res.data.data.id}`);
      } else navigate(target.path!);
      addRecent(userId, { key, title, detail, target });
      onClose();
    } catch (err) {
      if (!ended()) toast.error(extractServerError(err, "Could not open that"));
    }
  };

  const inputRef = useRef<HTMLInputElement>(null);
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const step = e.key === "ArrowDown" ? 1 : -1;
      if (items.length)
        setActive((selected + step + items.length) % items.length);
    } else if (e.key === "Enter" && items[selected]) {
      e.preventDefault();
      void choose(items[selected]);
    }
  };

  const message = !text.trim()
    ? items.length
      ? ""
      : "Type at least two characters."
    : !long
      ? "Type at least two characters."
      : current && isError
        ? "Search failed. Try again."
        : !current || !data
          ? "Searching…"
          : items.length === 0
            ? "Nothing found."
            : "";

  return (
    <Modal isOpen onClose={onClose} title="Search" align="top">
      <label className="flex items-center gap-2 border border-hairline rounded-md px-2.5 mb-2 focus-within:border-primary">
        <Search size={14} className="text-ink-muted flex-shrink-0" />
        <input
          ref={inputRef}
          autoFocus
          type="search"
          role="combobox"
          aria-label="Search the branch"
          aria-expanded={items.length > 0}
          aria-controls="search-results"
          aria-activedescendant={
            items.length ? `search-${selected}` : undefined
          }
          maxLength={100}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={onKeyDown}
          placeholder="Events, tasks, messages, people"
          className="w-full min-w-0 bg-transparent py-2 text-body-sm text-ink outline-none"
        />
      </label>

      <div
        role="group"
        aria-label="Show only"
        className="flex flex-wrap gap-1 mb-1"
      >
        {[undefined, ...KINDS].map((kind) => (
          <button
            key={kind ?? "all"}
            type="button"
            aria-pressed={type === kind}
            onClick={() => {
              show(kind);
              // keep typing, and the arrow keys, going to the search box
              inputRef.current?.focus();
            }}
            className={`px-2 py-0.5 rounded-md border text-caption ${
              type === kind
                ? "bg-primary text-white border-primary"
                : "bg-surface text-ink-secondary border-hairline hover:bg-surface-hover"
            }`}
          >
            {kind ? GROUPS[kind] : "All"}
          </button>
        ))}
      </div>

      {asking && (
        <div
          role="alert"
          className="flex flex-wrap items-center gap-2 mb-1 p-2 rounded-md border border-hairline text-body-sm"
        >
          <span className="text-ink">
            Opening this discards your unsaved changes.
          </span>
          <Button
            type="button"
            size="sm"
            onClick={() => void choose(asking, true)}
          >
            Discard and open
          </Button>
          <button
            type="button"
            className="text-primary hover:underline"
            onClick={onClose}
          >
            Keep editing
          </button>
        </div>
      )}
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
              aria-selected={i === selected}
              onMouseMove={() => setActive(i)}
              onClick={() => void choose(item)}
              className={`w-full text-left px-2 py-1.5 rounded-md ${i === selected ? "bg-primary-soft" : ""}`}
            >
              <span
                className={`block truncate text-body-sm ${item.more ? "text-primary" : "text-ink"}`}
              >
                {item.title}
              </span>
              {item.detail && (
                <span className="block truncate text-caption text-ink-muted">
                  {item.detail}
                </span>
              )}
              {item.match && (
                <span className="block line-clamp-2 break-words text-caption text-ink-secondary">
                  {item.match}
                </span>
              )}
            </button>
          </li>
        ))}
      </ul>
    </Modal>
  );
}
