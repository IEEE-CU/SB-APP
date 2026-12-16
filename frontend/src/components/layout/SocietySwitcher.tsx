import { useState, useEffect, useCallback } from "react";
import { ChevronDown, Building2, Check } from "lucide-react";
import { useSocietyStore, Society } from "@/store/societyStore";
import api from "@/lib/api";

export default function SocietySwitcher() {
  const { activeSociety, societies, setActiveSociety, setSocieties } =
    useSocietyStore();
  const [isOpen, setIsOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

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

  return (
    <div className="relative">
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-canvas-soft hover:bg-canvas-soft/80 border border-hairline/60 text-ink transition-colors"
      >
        <Building2 size={16} className="text-primary" />
        <span className="text-body-sm font-medium max-w-[140px] truncate">
          {activeSociety
            ? activeSociety.shortName || activeSociety.name
            : "Select Society"}
        </span>
        <ChevronDown
          size={14}
          className={`text-ink-muted transition-transform ${isOpen ? "rotate-180" : ""}`}
        />
      </button>

      {isOpen && (
        <div
          className="absolute left-0 mt-2 w-56 bg-surface border border-hairline/60 rounded-xl shadow-xl z-50 py-1"
          onClick={() => setIsOpen(false)}
        >
          <div className="px-3 py-1.5 text-[11px] font-bold tracking-wider text-ink-faint uppercase">
            Switch Society / Workspace
          </div>
          {loading ? (
            <div className="px-3 py-2 text-caption text-ink-muted">
              Loading...
            </div>
          ) : error ? (
            <div className="px-3 py-2 text-caption text-red-500">{error}</div>
          ) : societies.length === 0 ? (
            <div className="px-3 py-2 text-caption text-ink-muted">
              No active societies
            </div>
          ) : (
            societies.map((society: Society) => (
              <button
                key={society.id}
                onClick={() => setActiveSociety(society)}
                className={`w-full flex items-center justify-between px-3 py-2 text-body-sm text-left hover:bg-canvas-soft transition-colors ${
                  activeSociety?.id === society.id
                    ? "text-primary font-semibold"
                    : "text-ink-secondary"
                }`}
              >
                <div className="flex flex-col truncate">
                  <span className="truncate">{society.name}</span>
                  <span className="text-[10px] text-ink-muted capitalize">
                    {(society.type || "SOCIETY")
                      .toLowerCase()
                      .replace(/_/g, " ")}
                  </span>
                </div>
                {activeSociety?.id === society.id && (
                  <Check size={14} className="text-primary flex-shrink-0" />
                )}
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );
}
