import { useAuthStore } from "@/store/authStore";
import { useSocietyStore } from "@/store/societyStore";

/**
 * Makes the unit the active one, for pages that show one unit at a time. Unlike
 * switchToUnit, this also moves the picker of someone who sees every unit.
 */
export async function showUnit(societyId: string) {
  const store = useSocietyStore.getState();
  const unit = store.societies.find((s) => s.id === societyId);
  if (!unit || store.activeSocietyId === societyId) return;
  store.setActiveSociety(unit);
  if (!store.seesAll) await useAuthStore.getState().fetchPermissions();
}
