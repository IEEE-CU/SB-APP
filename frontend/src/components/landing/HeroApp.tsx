export function HeroApp() {
  const nav = [
    "Dashboard",
    "My Tasks",
    "Calendar",
    "Events",
    "Projects",
    "Reports",
    "Chat",
    "Officers",
  ];
  return (
    <div className="overflow-hidden rounded-2xl border border-hairline bg-surface shadow-[0_24px_60px_-24px_rgba(0,40,70,0.35)]">
      <div className="flex items-center justify-between border-b border-hairline px-4 py-2.5">
        <span className="flex gap-1.5" aria-hidden="true">
          <i className="h-2.5 w-2.5 rounded-full bg-hairline" />
          <i className="h-2.5 w-2.5 rounded-full bg-hairline" />
          <i className="h-2.5 w-2.5 rounded-full bg-hairline" />
        </span>
        <span className="text-caption text-ink-muted">
          Sample screen, not real data
        </span>
      </div>
      <div className="grid sm:grid-cols-[200px_1fr]">
        <aside className="hidden border-r border-hairline bg-canvas-soft p-3 sm:block">
          <p className="mb-3 rounded-lg border border-hairline bg-surface px-3 py-2 text-body-sm font-medium">
            Computer Society
          </p>
          <ul className="space-y-0.5">
            {nav.map((item, index) => (
              <li
                key={item}
                className={`rounded-md px-3 py-1.5 text-body-sm ${index === 0 ? "bg-primary-soft font-semibold text-primary" : "text-ink-secondary"}`}
              >
                {item}
              </li>
            ))}
          </ul>
        </aside>
        <div className="p-4 sm:p-6">
          <div className="flex items-center justify-between">
            <p className="text-[20px] font-semibold">Dashboard</p>
            <span className="rounded-lg bg-primary px-3 py-1.5 text-caption font-medium text-on-primary">
              New event
            </span>
          </div>
          <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
            {[
              ["Open tasks", "6"],
              ["Events", "3"],
              ["Projects", "2"],
              ["Reports", "1"],
            ].map(([label, value]) => (
              <div
                key={label}
                className="rounded-xl border border-hairline p-3.5"
              >
                <p className="text-caption text-ink-muted">{label}</p>
                <p className="mt-1 text-[22px] font-semibold">{value}</p>
              </div>
            ))}
          </div>
          <div className="mt-4 grid gap-4 lg:grid-cols-2">
            <div className="rounded-xl border border-hairline">
              <p className="border-b border-hairline px-4 py-2.5 text-body-sm font-medium">
                My tasks
              </p>
              {[
                "Draft the talk report",
                "Send workshop invites",
                "Book Lab 2",
              ].map((task) => (
                <p
                  key={task}
                  className="flex items-center gap-2.5 border-b border-hairline px-4 py-2.5 text-body-sm last:border-b-0"
                >
                  <span className="h-3.5 w-3.5 rounded border border-ink-faint" />
                  {task}
                </p>
              ))}
            </div>
            <div className="rounded-xl border border-hairline">
              <p className="border-b border-hairline px-4 py-2.5 text-body-sm font-medium">
                Upcoming events
              </p>
              {[
                ["Technical talk", "12 Feb"],
                ["Branch orientation", "3 Mar"],
                ["Workshop series", "21 Mar"],
              ].map(([name, date]) => (
                <p
                  key={name}
                  className="flex items-center justify-between border-b border-hairline px-4 py-2.5 text-body-sm last:border-b-0"
                >
                  {name}
                  <span className="text-caption text-ink-muted">{date}</span>
                </p>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
