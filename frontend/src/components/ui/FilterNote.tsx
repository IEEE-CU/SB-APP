import type { ReactNode } from "react";

/** Says what a list has been narrowed to, with the way back to all of it. */
export default function FilterNote({
  children,
  onClear,
}: {
  children: ReactNode;
  onClear: () => void;
}) {
  return (
    <p className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-md border border-hairline bg-canvas-soft px-3 py-2 text-body-sm text-ink">
      <span>{children}</span>
      <button
        type="button"
        onClick={onClear}
        className="font-medium text-primary hover:underline"
      >
        Show all
      </button>
    </p>
  );
}
