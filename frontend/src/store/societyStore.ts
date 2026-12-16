import { create } from "zustand";
import type { SocietyType } from "@/types/models";

export interface Society {
  id: string;
  name: string;
  shortName: string;
  type: SocietyType;
  isActive?: boolean;
  logoUrl?: string;
}

interface SocietyState {
  activeSocietyId: string | null;
  activeSociety: Society | null;
  societies: Society[];
  setActiveSociety: (society: Society) => void;
  setSocieties: (societies: Society[]) => void;
}

export const useSocietyStore = create<SocietyState>((set) => ({
  activeSocietyId: localStorage.getItem("activeSocietyId"),
  activeSociety: null,
  societies: [],
  setActiveSociety: (society) => {
    localStorage.setItem("activeSocietyId", society.id);
    set({ activeSocietyId: society.id, activeSociety: society });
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
}));
