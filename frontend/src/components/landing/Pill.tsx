import { type ReactNode } from "react";

export function Pill({
  children,
  tone = "muted",
}: {
  children: ReactNode;
  tone?: "muted" | "primary" | "solid";
}) {
  const classes = {
    muted: "bg-canvas-soft text-ink-muted",
    primary: "bg-primary-soft text-primary",
    solid: "bg-primary text-on-primary",
  }[tone];
  return (
    <span
      className={`rounded-md px-2 py-0.5 text-caption font-medium ${classes}`}
    >
      {children}
    </span>
  );
}
