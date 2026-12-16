import type {
  InputHTMLAttributes,
  ReactNode,
  TextareaHTMLAttributes,
} from "react";
import { forwardRef } from "react";

/** Label / value rows under the title, ClickUp style. */
export function PropertyList({ children }: { children: ReactNode }) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-1">
      {children}
    </div>
  );
}

export function Property({
  label,
  icon,
  htmlFor,
  error,
  children,
}: {
  label: string;
  icon: ReactNode;
  htmlFor?: string;
  error?: string;
  children: ReactNode;
}) {
  const Label = htmlFor ? "label" : "span";
  return (
    <div className="min-w-0">
      <div className="flex items-center gap-2 min-h-9">
        <Label
          htmlFor={htmlFor}
          className="w-32 shrink-0 inline-flex items-center gap-2 text-caption text-ink-muted"
        >
          <span aria-hidden="true">{icon}</span>
          {label}
        </Label>
        <div className="min-w-0 flex-1">{children}</div>
      </div>
      {/* SelectChip and DatePicker print their own errors. */}
      {htmlFor && error && (
        <p className="pl-[8.5rem] text-caption text-red-600">{error}</p>
      )}
    </div>
  );
}

/** Quiet input for a property value: looks like text until hovered or focused. */
export const PropertyInput = forwardRef<
  HTMLInputElement,
  InputHTMLAttributes<HTMLInputElement>
>(function PropertyInput({ className = "", ...props }, ref) {
  return (
    <input
      ref={ref}
      {...props}
      className={`h-8 w-full rounded-md border border-transparent bg-transparent px-2 text-body-sm text-ink placeholder:text-ink-faint hover:bg-surface-hover focus:border-primary focus:bg-surface focus:outline-none ${className}`}
    />
  );
});

export function Section({
  title,
  action,
  children,
}: {
  title: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="flex flex-col gap-2.5">
      <div className="flex items-center justify-between gap-3 min-h-7">
        <h2 className="text-section text-ink">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

/** Writing area that grows with its content. */
export const DocumentTextarea = forwardRef<
  HTMLTextAreaElement,
  TextareaHTMLAttributes<HTMLTextAreaElement> & { error?: string }
>(function DocumentTextarea({ error, ...props }, ref) {
  return (
    <div className="flex flex-col gap-1">
      <textarea
        ref={ref}
        {...props}
        style={{ fieldSizing: "content" } as React.CSSProperties}
        aria-invalid={Boolean(error)}
        className={`w-full min-h-40 resize-y rounded-md border bg-canvas-soft px-4 py-3 text-body-sm leading-relaxed text-ink placeholder:text-ink-faint focus:bg-surface focus:border-primary focus:outline-none ${error ? "border-red-500" : "border-hairline"}`}
      />
      {error && <span className="text-caption text-red-600">{error}</span>}
    </div>
  );
});
