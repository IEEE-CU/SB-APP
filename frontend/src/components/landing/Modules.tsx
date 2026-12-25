import { useState } from "react";
import { ArrowRight } from "lucide-react";
import { MODULES, frame, type ModuleKey } from "@/components/landing/data";
import { ModulePanel } from "@/components/landing/ModulePanel";

export function Modules() {
  const [selected, setSelected] = useState<ModuleKey>("events");
  const module = MODULES.find((m) => m.key === selected) ?? MODULES[0];
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[280px_minmax(0,1fr)]">
      <div className={`${frame} min-w-0 p-4`}>
        <p className="mb-3 px-1 text-[16px] font-semibold">Modules</p>
        <div
          role="tablist"
          aria-label="Modules"
          className="flex flex-wrap gap-1.5 lg:flex-col"
        >
          {MODULES.map((item) => (
            <button
              key={item.key}
              type="button"
              role="tab"
              aria-selected={item.key === selected}
              onClick={() => setSelected(item.key)}
              className={`flex shrink-0 items-center gap-3 rounded-xl border px-3 py-2.5 text-left text-body-sm ${
                item.key === selected
                  ? "border-primary/30 bg-primary-soft font-semibold text-primary"
                  : "border-transparent text-ink-secondary hover:bg-surface-hover"
              }`}
            >
              <span
                className={`flex h-9 w-9 items-center justify-center rounded-lg ${item.key === selected ? "bg-primary text-on-primary" : "bg-primary-soft text-primary"}`}
              >
                {item.icon}
              </span>
              {item.name}
            </button>
          ))}
        </div>
      </div>

      <div
        role="tabpanel"
        className={`${frame} grid gap-6 p-5 sm:p-7 md:grid-cols-2`}
      >
        <div>
          <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-primary text-on-primary">
            {module.icon}
          </span>
          <h3 className="mt-4 text-[22px] font-semibold">{module.name}</h3>
          <p className="mt-1.5 text-[15px] leading-relaxed text-ink-secondary">
            {module.text}
          </p>
          <p className="mt-6 text-caption font-semibold tracking-wide text-ink-muted">
            KEY FEATURES
          </p>
          <ul className="mt-3 space-y-2.5">
            {module.features.map((feature) => (
              <li
                key={feature}
                className="flex gap-2.5 text-[15px] text-ink-secondary"
              >
                <ArrowRight size={16} className="mt-1 shrink-0 text-primary" />
                {feature}
              </li>
            ))}
          </ul>
        </div>
        <div className="flex flex-col justify-start rounded-xl bg-canvas-soft p-4">
          <ModulePanel module={selected} />
          <p className="mt-3 text-center text-caption text-ink-muted">
            Sample data
          </p>
        </div>
      </div>
    </div>
  );
}
