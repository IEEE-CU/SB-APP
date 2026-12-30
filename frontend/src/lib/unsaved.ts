import { useEffect } from "react";

/* Which editors hold work that would be lost if their page were thrown away. */
const open = new Set<symbol>();

export const hasUnsaved = () => open.size > 0;

export function useUnsaved(dirty: boolean) {
  useEffect(() => {
    if (!dirty) return;
    const own = Symbol("unsaved");
    open.add(own);
    return () => {
      open.delete(own);
    };
  }, [dirty]);
}
