import type { ReactNode } from "react";

interface StatTileProps {
  label: string;
  value: string | number;
  icon?: ReactNode;
  hint?: string;
  onClick?: () => void;
  className?: string;
}

export default function StatTile({
  label,
  value,
  icon,
  hint,
  onClick,
  className = "",
}: StatTileProps) {
  const Tag = onClick ? "button" : "div";

  return (
    <Tag
      type={onClick ? "button" : undefined}
      onClick={onClick}
      className={`flex items-center justify-between gap-3 p-3.5 rounded-md border border-hairline bg-surface text-left w-full ${
        onClick ? "hover:bg-surface-hover cursor-pointer" : ""
      } ${className}`}
    >
      <div className="min-w-0">
        <p className="text-caption text-ink-muted truncate">{label}</p>
        <p className="text-title text-ink tabular-nums mt-0.5">{value}</p>
        {hint && (
          <p className="text-caption text-ink-faint truncate mt-0.5">{hint}</p>
        )}
      </div>
      {icon && (
        <div className="w-8 h-8 rounded-md bg-canvas-soft border border-hairline flex items-center justify-center text-primary flex-shrink-0">
          {icon}
        </div>
      )}
    </Tag>
  );
}
