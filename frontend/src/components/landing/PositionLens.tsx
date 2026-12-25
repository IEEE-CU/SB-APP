import { useState } from "react";
import { Lock } from "lucide-react";
import {
  AREAS,
  POSITIONS,
  LEVEL_TONE,
  SIDEBAR,
} from "@/components/landing/data";

export function PositionLens() {
  const [selected, setSelected] = useState(POSITIONS[0].key);
  const position = POSITIONS.find((p) => p.key === selected) ?? POSITIONS[0];
  const levelOf = (area?: (typeof AREAS)[number]) =>
    area ? position.levels[AREAS.indexOf(area)] : "View";

  return (
    <div className="overflow-hidden rounded-2xl border-2 border-primary/25 bg-surface shadow-elevated">
      <div
        role="tablist"
        aria-label="Positions"
        className="flex flex-wrap gap-1.5 border-b border-hairline bg-canvas p-2.5 sm:p-3"
      >
        {POSITIONS.map((item) => (
          <button
            key={item.key}
            type="button"
            role="tab"
            aria-selected={item.key === selected}
            onClick={() => setSelected(item.key)}
            className={`shrink-0 rounded-lg border px-3 py-1.5 text-body-sm sm:px-3.5 sm:py-2 ${
              item.key === selected
                ? "border-primary bg-primary font-semibold text-on-primary shadow-soft-1"
                : "border-hairline bg-surface text-ink-secondary hover:bg-surface-hover hover:text-ink"
            }`}
          >
            {item.name}
          </button>
        ))}
      </div>

      <div role="tabpanel" className="grid lg:grid-cols-[240px_1fr]">
        <div className="border-b border-hairline bg-canvas-soft/70 p-4 lg:border-b-0 lg:border-r">
          <p className="font-mono text-caption font-semibold text-primary">
            cs-{position.key}
          </p>
          <p className="mt-1 text-body-sm leading-relaxed text-ink-secondary">
            {position.summary}
          </p>
          <p className="mt-4 text-caption font-semibold text-ink-muted">
            Sidebar for this position
          </p>
          <ul className="mt-2 space-y-0.5">
            {SIDEBAR.map((item) => {
              const hidden = levelOf(item.area) === "None";
              return (
                <li
                  key={item.label}
                  className={`flex items-center justify-between rounded-md px-2.5 py-1.5 text-body-sm ${
                    hidden
                      ? "text-ink-faint line-through"
                      : "bg-surface font-medium text-ink"
                  }`}
                >
                  {item.label}
                  {hidden && <Lock size={12} aria-label="Hidden" />}
                </li>
              );
            })}
          </ul>
        </div>

        <div className="bg-surface p-4 sm:p-5">
          <p className="text-caption font-semibold text-ink-muted">
            What they can do
          </p>
          <ul className="mt-3 grid grid-cols-2 gap-2.5 sm:gap-3 lg:grid-cols-3">
            {AREAS.map((area, index) => {
              const level = position.levels[index];
              return (
                <li
                  key={area}
                  className="rounded-lg border border-hairline bg-canvas-soft/50 px-3.5 py-3.5 sm:py-5"
                >
                  <p className="text-caption font-medium text-ink-secondary">
                    {area}
                  </p>
                  <span
                    className={`mt-2 inline-block rounded-md px-2.5 py-1 text-body-sm font-semibold ${LEVEL_TONE[level]}`}
                  >
                    {level}
                  </span>
                </li>
              );
            })}
          </ul>
          <p className="mt-4 text-body-sm leading-relaxed text-ink-muted">
            These are the defaults. The SB Branch Counselor and the Local
            Advisory Committee see every unit and can change any of them.
          </p>
        </div>
      </div>
    </div>
  );
}
