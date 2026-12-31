import { useAuthStore } from "@/store/authStore";
import { useSocietyStore } from "@/store/societyStore";

/**
 * Makes the unit the active one, for pages that show one unit at a time. Unlike
 * switchToUnit, this also moves the picker of someone who sees every unit.
 * Throws, staying on the earlier unit, when the permissions for this one cannot be read.
 */
export async function showUnit(societyId: string) {
  const store = useSocietyStore.getState();
  const unit = store.societies.find((s) => s.id === societyId);
  if (!unit || store.activeSocietyId === societyId) return;
  const before = store.activeSociety;
  store.setActiveSociety(unit);
  if (store.seesAll) return;
  if (!(await useAuthStore.getState().fetchPermissions())) {
    // not over a unit picked since, nor into a session that has been cleared
    if (useSocietyStore.getState().activeSocietyId === societyId)
      store.setActiveSociety(before);
    throw new Error("Could not switch unit");
  }
}
