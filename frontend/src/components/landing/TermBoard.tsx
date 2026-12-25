import { MONTHS, TERMS, BAR_TONE } from "@/components/landing/data";

export function TermBoard() {
  return (
    <div className="hidden overflow-hidden rounded-xl border border-hairline bg-surface sm:block">
      <div className="flex items-center justify-between gap-3 border-b border-hairline px-4 py-3">
        <p className="text-body-md font-semibold text-ink">
          Computer Society, one year of positions
        </p>
        <span className="text-body-sm text-ink-secondary">
          Illustration, not real data
        </span>
      </div>
      <div className="relative">
        <div className="grid grid-cols-[156px_1fr]">
          <div className="h-8 border-b-0" />
          <div className="relative h-8">
            <span className="absolute left-1/2 top-1.5 -translate-x-1/2 rounded-md bg-ink px-2.5 py-0.5 text-caption font-semibold text-canvas">
              Handover
            </span>
          </div>
          <div className="border-b border-hairline" />
          <div className="grid grid-cols-12 border-b border-hairline">
            {MONTHS.map((month) => (
              <span
                key={month}
                className="border-l border-hairline py-2 text-center text-body-sm font-medium text-ink-secondary first:border-l-0"
              >
                {month}
              </span>
            ))}
          </div>
          {TERMS.map((row) => (
            <div key={row.key} className="contents">
              <div className="flex h-12 items-center border-b border-hairline px-4 font-mono text-body-sm font-medium text-ink last:border-b-0">
                {row.key}
              </div>
              <div className="relative h-12 border-b border-hairline last:border-b-0">
                <div className="absolute inset-0 grid grid-cols-12">
                  {MONTHS.map((month) => (
                    <span
                      key={month}
                      className="border-l border-hairline first:border-l-0"
                    />
                  ))}
                </div>
                {row.bars.map((bar) => (
                  <span
                    key={bar.label}
                    className={`absolute top-2 flex h-8 items-center truncate rounded-md px-2.5 text-body-sm font-semibold ${BAR_TONE[bar.tone]}`}
                    style={{
                      left: `${(bar.from / 12) * 100}%`,
                      width: `calc(${((bar.to - bar.from) / 12) * 100}% - 2px)`,
                    }}
                  >
                    {bar.label}
                  </span>
                ))}
              </div>
            </div>
          ))}
        </div>
        <div className="pointer-events-none absolute bottom-0 left-[156px] right-0 top-8">
          <span className="absolute inset-y-0 left-1/2 border-l-2 border-ink" />
        </div>
      </div>
    </div>
  );
}

/** Phone layout of the same illustration: one thin year bar per position. */
export function TermBoardCompact() {
  return (
    <div className="overflow-hidden rounded-xl border border-hairline bg-surface sm:hidden">
      <div className="border-b border-hairline px-4 py-3">
        <p className="text-body-md font-semibold text-ink">
          Computer Society, one year of positions
        </p>
        <p className="mt-0.5 text-body-sm text-ink-secondary">
          Illustration, not real data
        </p>
      </div>
      <div className="flex justify-between border-b border-hairline bg-canvas-soft px-4 py-2 text-body-sm font-medium text-ink-secondary">
        <span>Aug</span>
        <span className="font-semibold text-ink">Handover</span>
        <span>Jul</span>
      </div>
      <ul className="divide-y divide-hairline">
        {TERMS.map((row) => (
          <li key={row.key} className="px-4 py-3">
            <p className="font-mono text-body-sm font-semibold text-ink">
              {row.key}
            </p>
            <div className="relative mt-2 h-3.5 rounded-full bg-canvas-soft">
              {row.bars.map((bar) => (
                <span
                  key={bar.label}
                  className={`absolute top-0 h-3.5 rounded-full ${BAR_TONE[bar.tone]}`}
                  style={{
                    left: `${(bar.from / 12) * 100}%`,
                    width: `calc(${((bar.to - bar.from) / 12) * 100}% - 2px)`,
                  }}
                />
              ))}
              <span className="absolute -inset-y-1 left-1/2 border-l-2 border-ink" />
            </div>
            <p className="mt-2 text-body-sm font-medium text-ink">
              {row.bars.map((bar) => bar.label).join(", then ")}
            </p>
          </li>
        ))}
      </ul>
    </div>
  );
}
