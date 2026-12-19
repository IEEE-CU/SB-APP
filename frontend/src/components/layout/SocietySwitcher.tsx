import { useState, useEffect, useCallback, useRef } from "react";
import { ChevronDown, Check, AlertCircle } from "lucide-react";
import SocietyLogo from "@/components/ui/SocietyLogo";
import {
  useSocietyStore,
  type Society,
  type UnitEntry,
} from "@/store/societyStore";
import { useAuthStore } from "@/store/authStore";
import { clearApiCache } from "@/lib/apiCache";
import api from "@/lib/api";

interface SocietySwitcherProps {
  compact?: boolean;
}

export default function SocietySwitcher({
  compact = false,
}: SocietySwitcherProps) {
  const {
    activeSociety,
    activeSocietyId,
    societies,
    units,
    seesAll,
    setActiveSociety,
    setUnitsData,
  } = useSocietyStore();
  const { fetchPermissions, isAuthenticated } = useAuthStore();
  const [isOpen, setIsOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  const fetchUnits = useCallback(async () => {
    if (!isAuthenticated) return;
    try {
      setLoading(true);
      setError(null);
      const unitsRes = await api.get("/me/units");
      const data = unitsRes.data?.data || unitsRes.data || {};
      const nextSeesAll = Boolean(data.seesAll);
      const nextUnits: UnitEntry[] = Array.isArray(data.units)
        ? data.units
        : [];

      let nextSocieties: Society[] | undefined;
      if (nextSeesAll) {
        const socRes = await api.get("/societies", {
          params: { page: 1, limit: 100 },
        });
        nextSocieties = (
          (socRes.data?.data || socRes.data || []) as Society[]
        ).filter((s) => s.isActive !== false);
      }

      const prevId = useSocietyStore.getState().activeSocietyId;
      setUnitsData({
        seesAll: nextSeesAll,
        units: nextUnits,
        societies: nextSocieties,
      });
      const nextId = useSocietyStore.getState().activeSocietyId;
      if (prevId !== nextId) {
        clearApiCache();
        await fetchPermissions();
      }
    } catch {
      setUnitsData({ seesAll: false, units: [], societies: [] });
      setError("Failed to load units");
    } finally {
      setLoading(false);
    }
  }, [isAuthenticated, setUnitsData, fetchPermissions]);

  useEffect(() => {
    void fetchUnits();
    const onUpdated = () => fetchUnits();
    const onUnitReset = () => {
      void fetchPermissions();
      void fetchUnits();
    };
    window.addEventListener("societies-updated", onUpdated);
    window.addEventListener("unit-reset", onUnitReset);
    return () => {
      window.removeEventListener("societies-updated", onUpdated);
      window.removeEventListener("unit-reset", onUnitReset);
    };
  }, [fetchUnits, fetchPermissions]);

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

  const handleSelectUnit = async (society: Society | null) => {
    setIsOpen(false);
    const nextId = society?.id || null;
    if (nextId === activeSocietyId) return;
    setActiveSociety(society);
    clearApiCache();
    await fetchPermissions();
  };

  // Single unit and not seesAll: show its name with no dropdown.
  const isSingleFixedUnit = !seesAll && units.length <= 1;
  const singleUnitName = units[0]?.name || activeSociety?.name || "No unit";

  if (isSingleFixedUnit && !loading && !error) {
    return (
      <div
        title={singleUnitName}
        className={`w-full flex items-center gap-2 rounded-md bg-surface border border-hairline text-ink ${
          compact ? "justify-center h-8 px-1.5" : "h-8 px-2.5"
        }`}
      >
        <SocietyLogo
          shortName={units[0]?.shortName || activeSociety?.shortName}
          size={18}
        />
        {!compact && (
          <span className="text-body-sm font-medium truncate">
            {singleUnitName}
          </span>
        )}
      </div>
    );
  }

  const buttonLabel = error
    ? "Error loading"
    : activeSociety
      ? activeSociety.shortName || activeSociety.name
      : seesAll
        ? "All units"
        : "No unit";

  return (
    <div ref={containerRef} className="relative w-full">
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        title={
          activeSociety
            ? activeSociety.name
            : seesAll
              ? "All units"
              : "Select unit"
        }
        className={`w-full flex items-center gap-2 rounded-md bg-surface hover:bg-surface-hover border border-hairline text-ink ${
          compact ? "justify-center h-8 px-1.5" : "justify-between h-8 px-2.5"
        }`}
      >
        <div className="flex items-center gap-2 min-w-0">
          {error ? (
            <AlertCircle size={15} className="text-red-500 flex-shrink-0" />
          ) : (
            <SocietyLogo shortName={activeSociety?.shortName} size={18} />
          )}
          {!compact && (
            <span className="text-body-sm font-medium truncate">
              {buttonLabel}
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
        <div className="absolute left-0 mt-1.5 w-56 bg-surface border border-hairline rounded-md shadow-popover z-50 py-1">
          <div className="px-3 py-1.5 text-caption font-medium text-ink-muted border-b border-hairline">
            Switch unit
          </div>
          {loading ? (
            <div className="px-3 py-2 text-caption text-ink-muted">
              Loading...
            </div>
          ) : error ? (
            <div className="px-3 py-2 text-caption text-red-600">{error}</div>
          ) : (
            <div className="max-h-64 overflow-y-auto py-0.5">
              {seesAll && (
                <button
                  type="button"
                  onClick={() => handleSelectUnit(null)}
                  className={`w-full flex items-center justify-between px-3 py-1.5 text-body-sm text-left hover:bg-surface-hover ${
                    activeSocietyId === null
                      ? "text-primary font-medium"
                      : "text-ink-secondary"
                  }`}
                >
                  <span className="truncate">All units</span>
                  {activeSocietyId === null && (
                    <Check size={14} className="text-primary flex-shrink-0" />
                  )}
                </button>
              )}
              {societies.length === 0 && !seesAll ? (
                <div className="px-3 py-2 text-caption text-ink-muted">
                  No active units
                </div>
              ) : (
                societies.map((society: Society) => (
                  <button
                    type="button"
                    key={society.id}
                    onClick={() => handleSelectUnit(society)}
                    className={`w-full flex items-center justify-between px-3 py-1.5 text-body-sm text-left hover:bg-surface-hover ${
                      activeSocietyId === society.id
                        ? "text-primary font-medium"
                        : "text-ink-secondary"
                    }`}
                  >
                    <SocietyLogo
                      shortName={society.shortName}
                      size={18}
                      className="mr-2"
                    />
                    <div className="flex flex-col min-w-0 flex-1">
                      <span className="truncate">{society.name}</span>
                      {society.shortName && (
                        <span className="text-caption text-ink-muted truncate">
                          {society.shortName}
                        </span>
                      )}
                    </div>
                    {activeSocietyId === society.id && (
                      <Check size={14} className="text-primary flex-shrink-0" />
                    )}
                  </button>
                ))
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
