import { useEffect } from "react";
import { create } from "zustand";

interface BreadcrumbState {
  segmentLabels: Record<string, string>;
  setSegmentLabel: (segment: string, label: string) => void;
  clearSegmentLabel: (segment: string) => void;
}

export const useBreadcrumbStore = create<BreadcrumbState>((set) => ({
  segmentLabels: {},
  setSegmentLabel: (segment, label) =>
    set((state) => {
      if (state.segmentLabels[segment] === label) return state;
      return {
        segmentLabels: { ...state.segmentLabels, [segment]: label },
      };
    }),
  clearSegmentLabel: (segment) =>
    set((state) => {
      if (!(segment in state.segmentLabels)) return state;
      const next = { ...state.segmentLabels };
      delete next[segment];
      return { segmentLabels: next };
    }),
}));

/**
 * Registers a human-readable breadcrumb label for a dynamic route segment
 * (e.g. a record ID or slug), showing `loadingFallback` while the record loads
 * so raw database IDs are never displayed in the header breadcrumb.
 */
export function useBreadcrumbLabel(
  segment: string | undefined,
  label: string | null | undefined,
  loadingFallback = "Details",
) {
  const setSegmentLabel = useBreadcrumbStore((s) => s.setSegmentLabel);
  const clearSegmentLabel = useBreadcrumbStore((s) => s.clearSegmentLabel);

  useEffect(() => {
    if (!segment) return;
    const resolved = label?.trim() || loadingFallback;
    setSegmentLabel(segment, resolved);
    return () => {
      clearSegmentLabel(segment);
    };
  }, [segment, label, loadingFallback, setSegmentLabel, clearSegmentLabel]);
}
