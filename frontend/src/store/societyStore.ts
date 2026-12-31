import { create } from "zustand";
import type { SocietyType } from "@/types/models";

export interface Society {
  id: string;
  name: string;
  shortName: string;
  type?: SocietyType;
  isActive?: boolean;
  logoUrl?: string;
}

export interface UnitEntry {
  societyId: string | null;
  name: string;
  shortName: string;
  role: string;
  roleKey: string;
}

/** A unit picked whose permissions are still being read. */
export interface Switching {
  id: string;
  /** The unit to go back to: the last one whose permissions were read. */
  from: Society | null;
  done: Promise<void>;
}

interface SocietyState {
  switching: Switching | null;
  activeSocietyId: string | null;
  activeSociety: Society | null;
  societies: Society[];
  units: UnitEntry[];
  seesAll: boolean;
  setActiveSociety: (society: Society | null) => void;
  setSocieties: (societies: Society[]) => void;
  setUnitsData: (data: {
    seesAll: boolean;
    units: UnitEntry[];
    societies?: Society[];
  }) => void;
  clearActiveSociety: () => void;
  reset: () => void;
}

export const useSocietyStore = create<SocietyState>((set) => ({
  activeSocietyId: localStorage.getItem("activeSocietyId"),
  activeSociety: null,
  societies: [],
  units: [],
  seesAll: false,
  switching: null,

  setActiveSociety: (society) => {
    if (society?.id) {
      localStorage.setItem("activeSocietyId", society.id);
      set({ activeSocietyId: society.id, activeSociety: society });
    } else {
      localStorage.removeItem("activeSocietyId");
      set({ activeSocietyId: null, activeSociety: null });
    }
  },

  setSocieties: (societies) => {
    const activeOnly = societies.filter((s) => s.isActive !== false);
    const savedId = localStorage.getItem("activeSocietyId");
    const active =
      activeOnly.find((s) => s.id === savedId) || activeOnly[0] || null;
    set({
      societies: activeOnly,
      activeSociety: active,
      activeSocietyId: active?.id || null,
    });
  },

  setUnitsData: ({ seesAll, units, societies }) => {
    const savedId = localStorage.getItem("activeSocietyId");
    const list: Society[] = seesAll
      ? (societies || []).filter((s) => s.isActive !== false)
      : units
          .filter((u) => Boolean(u.societyId))
          .map((u) => ({
            id: u.societyId as string,
            name: u.name,
            shortName: u.shortName,
            isActive: true,
          }));

    let active: Society | null = null;
    if (seesAll) {
      active = savedId ? list.find((s) => s.id === savedId) || null : null;
      if (savedId && !active) {
        localStorage.removeItem("activeSocietyId");
      }
    } else {
      active =
        (savedId ? list.find((s) => s.id === savedId) : null) ||
        list[0] ||
        null;
      if (active?.id) {
        localStorage.setItem("activeSocietyId", active.id);
      } else {
        localStorage.removeItem("activeSocietyId");
      }
    }

    set({
      seesAll,
      units,
      societies: list,
      activeSociety: active,
      activeSocietyId: active?.id || null,
    });
  },

  clearActiveSociety: () => {
    localStorage.removeItem("activeSocietyId");
    set({ activeSocietyId: null, activeSociety: null });
  },

  reset: () => {
    localStorage.removeItem("activeSocietyId");
    set({
      activeSocietyId: null,
      activeSociety: null,
      societies: [],
      units: [],
      seesAll: false,
      switching: null,
    });
  },
}));
