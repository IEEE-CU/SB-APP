import { useEffect, useRef } from "react";
import { useSearchParams } from "react-router-dom";
import { useSocietyStore } from "@/store/societyStore";

// what a page's address narrows its list by
const FILTERS = ["unit", "list", "held", "term", "status", "overdue"];

/**
 * Drops a narrowing made for one unit once another is picked. It belongs in the layout:
 * the pages themselves are remounted by a unit change and cannot see it happen.
 */
export function useDropOtherUnitFilters() {
  const unit = useSocietyStore((s) => s.activeSocietyId);
  const [params, setParams] = useSearchParams();
  const last = useRef(unit);
  useEffect(() => {
    if (last.current === unit) return;
    last.current = unit;
    const asked = params.get("unit");
    if (!asked || asked === "all" || asked === unit) return;
    const next = new URLSearchParams(params);
    for (const key of FILTERS) next.delete(key);
    setParams(next, { replace: true });
  });
}
