import { useEffect, useRef } from "react";
import { useSocietyStore } from "@/store/societyStore";

/** Runs when another unit is picked: a narrowing made for the old one no longer applies. */
export function useOnUnitChange(run: () => void) {
  const unit = useSocietyStore((s) => s.activeSocietyId);
  const last = useRef(unit);
  useEffect(() => {
    if (last.current === unit) return;
    last.current = unit;
    run();
  });
}
