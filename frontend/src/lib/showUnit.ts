import { useAuthStore } from "@/store/authStore";
import { useSocietyStore, type Switching } from "@/store/societyStore";

/**
 * Makes the unit the active one, for pages that show one unit at a time. Unlike
 * switchToUnit, this also moves the picker of someone who sees every unit.
 * Throws, staying on the earlier unit, when the permissions for this one cannot be read.
 */
export async function showUnit(societyId: string) {
  const store = useSocietyStore.getState();
  if (store.activeSocietyId === societyId)
    // picked already, but its permissions may still be on the way
    return store.switching?.id === societyId ? store.switching.done : undefined;
  const unit = store.societies.find((s) => s.id === societyId);
  if (!unit) return;
  if (store.seesAll) return store.setActiveSociety(unit);
  const switching: Switching = {
    id: societyId,
    from: store.switching ? store.switching.from : store.activeSociety,
    done: Promise.resolve(),
  };
  useSocietyStore.setState({ switching });
  store.setActiveSociety(unit);
  switching.done = readPermissions(switching);
  return switching.done;
}

async function readPermissions(switching: Switching) {
  try {
    if (await useAuthStore.getState().fetchPermissions()) return;
    // not over a unit picked since, nor into a session that has been cleared
    const now = useSocietyStore.getState();
    if (now.activeSocietyId === switching.id)
      now.setActiveSociety(switching.from);
    throw new Error("Could not switch unit");
  } finally {
    if (useSocietyStore.getState().switching === switching)
      useSocietyStore.setState({ switching: null });
  }
}
