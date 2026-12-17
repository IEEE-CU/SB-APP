import { useMemo } from "react";
import { useSocietyStore } from "@/store/societyStore";

/**
 * Returns the societies/units the current user is allowed to act on
 * (all active societies when `seesAll` is true, otherwise only the units
 * the user holds) along with the currently selected unit from `societyStore`.
 */
export function useHeldSocieties() {
  const societies = useSocietyStore((s) => s.societies);
  const activeSocietyId = useSocietyStore((s) => s.activeSocietyId);
  const activeSociety = useSocietyStore((s) => s.activeSociety);
  const seesAll = useSocietyStore((s) => s.seesAll);

  const defaultSocietyId = useMemo(() => {
    if (activeSocietyId && societies.some((s) => s.id === activeSocietyId)) {
      return activeSocietyId;
    }
    if (!seesAll && societies.length === 1) {
      return societies[0].id;
    }
    return "";
  }, [activeSocietyId, societies, seesAll]);

  return {
    societies,
    activeSocietyId,
    activeSociety,
    seesAll,
    defaultSocietyId,
  };
}
