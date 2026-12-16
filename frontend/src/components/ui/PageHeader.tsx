import type { ReactNode } from "react";

interface PageHeaderProps {
  title: string;
  count?: number | string;
  subtitle?: string;
  actions?: ReactNode;
  className?: string;
}

export default function PageHeader({
  title,
  count,
  subtitle,
  actions,
  className = "",
}: PageHeaderProps) {
  return (
    <div
      className={`flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-hairline ${className}`}
    >
      <div className="flex items-baseline gap-2.5 min-w-0">
        <h1 className="text-title text-ink truncate">{title}</h1>
        {count !== undefined && (
          <span className="text-caption font-medium text-ink-muted tabular-nums">
            {count}
          </span>
        )}
        {subtitle && (
          <span className="hidden sm:inline text-body-sm text-ink-muted truncate">
            {subtitle}
          </span>
        )}
      </div>
      {actions && (
        <div className="flex items-center gap-2 flex-shrink-0">{actions}</div>
      )}
    </div>
  );
}
