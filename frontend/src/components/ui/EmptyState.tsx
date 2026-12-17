import type { ReactNode } from "react";

interface EmptyStateProps {
  icon?: ReactNode;
  title: string;
  description?: string;
  action?: ReactNode;
  className?: string;
}

export default function EmptyState({
  icon,
  title,
  description,
  action,
  className = "",
}: EmptyStateProps) {
  return (
    <div
      className={`flex flex-col items-center justify-center text-center py-8 px-4 border border-hairline rounded-md bg-surface ${className}`}
    >
      {icon && <div className="text-ink-muted mb-2">{icon}</div>}
      <p className="text-body-sm font-medium text-ink">{title}</p>
      {description && (
        <p className="text-caption text-ink-muted mt-1 max-w-md line-clamp-1">
          {description}
        </p>
      )}
      {action && <div className="mt-3">{action}</div>}
    </div>
  );
}
