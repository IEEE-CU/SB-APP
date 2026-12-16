import { useState, useEffect, useCallback, useRef } from "react";
import { ChevronDown, Building2, Check } from "lucide-react";
import { useSocietyStore, Society } from "@/store/societyStore";
import api from "@/lib/api";

interface SocietySwitcherProps {
  compact?: boolean;
}

export default function SocietySwitcher({
  compact = false,
}: SocietySwitcherProps) {
  const { activeSociety, societies, setActiveSociety, setSocieties } =
    useSocietyStore();
  const [isOpen, setIsOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  const fetchSocieties = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const res = await api.get("/societies", {
        params: { page: 1, limit: 100 },
      });
      const list = (res.data?.data || res.data || []) as Society[];
      setSocieties(list.filter((s) => s.isActive !== false));
    } catch {
      setSocieties([]);
      setError("Failed to load societies");
    } finally {
      setLoading(false);
    }
  }, [setSocieties]);

  useEffect(() => {
    fetchSocieties();
    const onUpdated = () => fetchSocieties();
    window.addEventListener("societies-updated", onUpdated);
    return () => window.removeEventListener("societies-updated", onUpdated);
  }, [fetchSocieties]);

  useEffect(() => {
    if (!isOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setIsOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [isOpen]);

  return (
    <div ref={containerRef} className="relative w-full">
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        title={
          activeSociety
            ? activeSociety.shortName || activeSociety.name
            : "Select workspace"
        }
        className={`w-full flex items-center gap-2 rounded-md bg-surface hover:bg-surface-hover border border-hairline text-ink ${
          compact ? "justify-center h-8 px-1.5" : "justify-between h-8 px-2.5"
        }`}
      >
        <div className="flex items-center gap-2 min-w-0">
          <Building2 size={15} className="text-primary flex-shrink-0" />
          {!compact && (
            <span className="text-body-sm font-medium truncate">
              {activeSociety
                ? activeSociety.shortName || activeSociety.name
                : "All workspaces"}
            </span>
          )}
        </div>
        {!compact && (
          <ChevronDown
            size={14}
            className={`text-ink-muted flex-shrink-0 ${isOpen ? "rotate-180" : ""}`}
          />
        )}
      </button>

      {isOpen && (
        <div
          className="absolute left-0 mt-1.5 w-56 bg-surface border border-hairline rounded-md shadow-popover z-50 py-1"
          onClick={() => setIsOpen(false)}
        >
          <div className="px-3 py-1.5 text-caption font-medium text-ink-muted border-b border-hairline">
            Switch workspace
          </div>
          {loading ? (
            <div className="px-3 py-2 text-caption text-ink-muted">
              Loading...
            </div>
          ) : error ? (
            <div className="px-3 py-2 text-caption text-red-600">{error}</div>
          ) : societies.length === 0 ? (
            <div className="px-3 py-2 text-caption text-ink-muted">
              No active societies
            </div>
          ) : (
            <div className="max-h-64 overflow-y-auto py-0.5">
              {societies.map((society: Society) => (
                <button
                  type="button"
                  key={society.id}
                  onClick={() => setActiveSociety(society)}
                  className={`w-full flex items-center justify-between px-3 py-1.5 text-body-sm text-left hover:bg-surface-hover ${
                    activeSociety?.id === society.id
                      ? "text-primary font-medium"
                      : "text-ink-secondary"
                  }`}
                >
                  <div className="flex flex-col min-w-0">
                    <span className="truncate">{society.name}</span>
                    <span className="text-caption text-ink-muted capitalize">
                      {(society.type || "society")
                        .toLowerCase()
                        .replace(/_/g, " ")}
                    </span>
                  </div>
                  {activeSociety?.id === society.id && (
                    <Check size={14} className="text-primary flex-shrink-0" />
                  )}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
