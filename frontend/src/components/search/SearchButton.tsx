import { useEffect, useState } from "react";
import { Search } from "lucide-react";
import SearchDialog from "./SearchDialog";

/** The header button and Ctrl+K (Cmd+K) both open the search box. */
export default function SearchButton() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (
        (e.ctrlKey || e.metaKey) &&
        !e.shiftKey &&
        !e.altKey &&
        e.key.toLowerCase() === "k"
      ) {
        e.preventDefault();
        setOpen(true);
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="p-1.5 rounded-md hover:bg-surface-hover text-ink-secondary"
        title="Search (Ctrl+K)"
        aria-label="Search"
      >
        <Search size={16} />
      </button>
      {open && <SearchDialog onClose={() => setOpen(false)} />}
    </>
  );
}
