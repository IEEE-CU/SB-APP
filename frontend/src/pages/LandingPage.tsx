import { useState } from "react";
import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import {
  CalendarDays,
  CheckSquare,
  FileText,
  FolderKanban,
  Lock,
  Megaphone,
  MessageSquare,
  Moon,
  Sun,
} from "lucide-react";
import { useAuthStore } from "@/store/authStore";
import { useThemeStore } from "@/store/themeStore";
import Button from "@/components/ui/Button";

const MONTHS = [
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
];

type Level = "Manage" | "Edit" | "View" | "Post" | "None";
const AREAS = [
  "Events",
  "Reports",
  "Finance",
  "Announcements",
  "Chat",
  "Officers",
] as const;

const POSITIONS: {
  key: string;
  name: string;
  summary: string;
  levels: Level[];
}[] = [
  {
    key: "chair",
    name: "Chair",
    summary: "Runs the unit and reports its officers.",
    levels: ["Manage", "Manage", "Manage", "Manage", "Manage", "Manage"],
  },
  {
    key: "chair-elect",
    name: "Chair Elect",
    summary: "Works alongside the chair, without changing officers.",
    levels: ["Manage", "Edit", "View", "Manage", "Manage", "View"],
  },
  {
    key: "secretary",
    name: "Secretary",
    summary: "Events, reports, announcements and attendance.",
    levels: ["Manage", "Edit", "None", "Manage", "Manage", "View"],
  },
  {
    key: "treasurer",
    name: "Treasurer",
    summary: "Money and budgets, with a read-only view of the rest.",
    levels: ["View", "View", "Manage", "View", "Post", "View"],
  },
  {
    key: "webmaster",
    name: "Webmaster",
    summary: "Announcements, chat and event pages.",
    levels: ["Edit", "None", "None", "Manage", "Manage", "View"],
  },
  {
    key: "faculty-advisor",
    name: "Faculty Advisor",
    summary: "Full access to the unit. Approves reports and new officers.",
    levels: ["Manage", "Manage", "Manage", "Manage", "Manage", "Manage"],
  },
  {
    key: "member",
    name: "Member",
    summary: "Sees their own unit and takes part in chat.",
    levels: ["View", "None", "None", "View", "Post", "None"],
  },
];

const STEPS: { title: string; text: string }[] = [
  {
    title: "Report your officers",
    text: "The chair adds each officer with a position and a term. The faculty advisor approves.",
  },
  {
    title: "Plan the year",
    text: "Create events and projects for your unit and put them on the calendar.",
  },
  {
    title: "Share the work",
    text: "Assign tasks, post announcements and talk in the unit's channels.",
  },
  {
    title: "Report and hand over",
    text: "Submit reports for approval. When a term ends, access ends with it.",
  },
];

type Bar = {
  from: number;
  to: number;
  label: string;
  tone: "solid" | "ended" | "pending";
};
const TERMS: { key: string; bars: Bar[] }[] = [
  {
    key: "cs-chair",
    bars: [{ from: 0, to: 12, label: "Full term, approved", tone: "solid" }],
  },
  {
    key: "cs-secretary",
    bars: [
      { from: 0, to: 6, label: "Term ended", tone: "ended" },
      { from: 6, to: 12, label: "Next secretary", tone: "solid" },
    ],
  },
  {
    key: "cs-webmaster",
    bars: [{ from: 1, to: 12, label: "Webmaster", tone: "solid" }],
  },
  {
    key: "cs-treasurer",
    bars: [
      {
        from: 0,
        to: 12,
        label: "Proposed by chair, awaiting advisor approval",
        tone: "pending",
      },
    ],
  },
];

const BAR_TONE: Record<Bar["tone"], string> = {
  solid: "bg-primary text-on-primary",
  ended: "bg-hairline text-ink-secondary",
  pending: "border border-dashed border-primary bg-primary-soft text-primary",
};

const LEVEL_TONE: Record<Level, string> = {
  Manage: "bg-primary text-on-primary",
  Edit: "bg-primary-soft text-primary",
  Post: "bg-primary-soft text-primary",
  View: "border border-hairline bg-canvas-soft text-ink-secondary",
  None: "border border-dashed border-hairline text-ink-faint",
};

const SIDEBAR: { label: string; area?: (typeof AREAS)[number] }[] = [
  { label: "Dashboard" },
  { label: "Events", area: "Events" },
  { label: "Reports", area: "Reports" },
  { label: "Finance", area: "Finance" },
  { label: "Announcements", area: "Announcements" },
  { label: "Chat", area: "Chat" },
  { label: "Officers", area: "Officers" },
];

function TermBoard() {
  return (
    <div className="hidden overflow-hidden rounded-xl border border-hairline bg-surface sm:block">
      <div className="flex items-center justify-between gap-3 border-b border-hairline px-4 py-3">
        <p className="text-body-sm font-medium">
          Computer Society, one year of positions
        </p>
        <span className="text-caption text-ink-muted">
          Illustration, not real data
        </span>
      </div>
      <div className="relative">
        <div className="grid grid-cols-[150px_1fr]">
          <div className="h-8 border-b-0" />
          <div className="relative h-8">
            <span className="absolute left-1/2 top-1.5 -translate-x-1/2 rounded-md bg-ink px-2 py-0.5 text-caption font-medium text-canvas">
              Handover
            </span>
          </div>
          <div className="border-b border-hairline" />
          <div className="grid grid-cols-12 border-b border-hairline">
            {MONTHS.map((month) => (
              <span
                key={month}
                className="border-l border-hairline py-2 text-center text-caption text-ink-muted first:border-l-0"
              >
                {month}
              </span>
            ))}
          </div>
          {TERMS.map((row) => (
            <div key={row.key} className="contents">
              <div className="flex h-12 items-center border-b border-hairline px-4 font-mono text-caption text-ink last:border-b-0">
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
                    className={`absolute top-2.5 flex h-7 items-center truncate rounded-md px-2.5 text-caption font-medium ${BAR_TONE[bar.tone]}`}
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
        <div className="pointer-events-none absolute bottom-0 left-[150px] right-0 top-8">
          <span className="absolute inset-y-0 left-1/2 border-l-2 border-ink" />
        </div>
      </div>
    </div>
  );
}

/** Phone layout of the same illustration: one thin year bar per position. */
function TermBoardCompact() {
  return (
    <div className="overflow-hidden rounded-xl border border-hairline bg-surface sm:hidden">
      <div className="border-b border-hairline px-4 py-3">
        <p className="text-body-sm font-medium">
          Computer Society, one year of positions
        </p>
        <p className="text-caption text-ink-muted">
          Illustration, not real data
        </p>
      </div>
      <div className="flex justify-between border-b border-hairline bg-canvas-soft px-4 py-2 text-caption text-ink-muted">
        <span>Aug</span>
        <span className="font-medium text-ink">Handover</span>
        <span>Jul</span>
      </div>
      <ul className="divide-y divide-hairline">
        {TERMS.map((row) => (
          <li key={row.key} className="px-4 py-3">
            <p className="font-mono text-caption text-ink">{row.key}</p>
            <div className="relative mt-2 h-3 rounded-full bg-canvas-soft">
              {row.bars.map((bar) => (
                <span
                  key={bar.label}
                  className={`absolute top-0 h-3 rounded-full ${BAR_TONE[bar.tone]}`}
                  style={{
                    left: `${(bar.from / 12) * 100}%`,
                    width: `calc(${((bar.to - bar.from) / 12) * 100}% - 2px)`,
                  }}
                />
              ))}
              <span className="absolute -inset-y-1 left-1/2 border-l-2 border-ink" />
            </div>
            <p className="mt-1.5 text-caption text-ink-secondary">
              {row.bars.map((bar) => bar.label).join(", then ")}
            </p>
          </li>
        ))}
      </ul>
    </div>
  );
}

function PositionLens() {
  const [selected, setSelected] = useState(POSITIONS[0].key);
  const position = POSITIONS.find((p) => p.key === selected) ?? POSITIONS[0];
  const levelOf = (area?: (typeof AREAS)[number]) =>
    area ? position.levels[AREAS.indexOf(area)] : "View";

  return (
    <div className="overflow-hidden rounded-xl border border-hairline bg-surface">
      <div
        role="tablist"
        aria-label="Positions"
        className="flex flex-wrap gap-1 border-b border-hairline bg-canvas-soft p-2"
      >
        {POSITIONS.map((item) => (
          <button
            key={item.key}
            type="button"
            role="tab"
            aria-selected={item.key === selected}
            onClick={() => setSelected(item.key)}
            className={`shrink-0 rounded-md px-3.5 py-2 text-body-sm ${
              item.key === selected
                ? "bg-primary font-semibold text-on-primary"
                : "text-ink-secondary hover:bg-surface-hover"
            }`}
          >
            {item.name}
          </button>
        ))}
      </div>

      <div role="tabpanel" className="grid lg:grid-cols-[240px_1fr]">
        <div className="border-b border-hairline p-4 lg:border-b-0 lg:border-r">
          <p className="font-mono text-caption text-primary">
            cs-{position.key}
          </p>
          <p className="mt-1 text-body-sm leading-relaxed text-ink-secondary">
            {position.summary}
          </p>
          <p className="mt-4 text-caption font-medium text-ink-muted">
            Sidebar for this position
          </p>
          <ul className="mt-2 space-y-0.5">
            {SIDEBAR.map((item) => {
              const hidden = levelOf(item.area) === "None";
              return (
                <li
                  key={item.label}
                  className={`flex items-center justify-between rounded-md px-2.5 py-1.5 text-body-sm ${
                    hidden ? "text-ink-faint line-through" : "bg-canvas-soft"
                  }`}
                >
                  {item.label}
                  {hidden && <Lock size={12} aria-label="Hidden" />}
                </li>
              );
            })}
          </ul>
        </div>

        <div className="p-4">
          <p className="text-caption font-medium text-ink-muted">
            What they can do
          </p>
          <ul className="mt-3 grid grid-cols-2 gap-3 lg:grid-cols-3">
            {AREAS.map((area, index) => {
              const level = position.levels[index];
              return (
                <li
                  key={area}
                  className="rounded-lg border border-hairline px-3.5 py-5"
                >
                  <p className="text-caption text-ink-muted">{area}</p>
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

function SampleCard({
  className = "",
  icon,
  title,
  text,
  children,
}: {
  className?: string;
  icon: ReactNode;
  title: string;
  text: string;
  children: ReactNode;
}) {
  return (
    <div
      className={`flex flex-col rounded-xl border border-hairline bg-surface p-5 ${className}`}
    >
      <div className="flex items-center gap-2.5">
        <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary-soft text-primary">
          {icon}
        </span>
        <h3 className="text-[16px] font-semibold">{title}</h3>
      </div>
      <p className="mt-2 text-[15px] leading-relaxed text-ink-secondary">
        {text}
      </p>
      <div className="mt-auto pt-4">{children}</div>
    </div>
  );
}

function Features() {
  return (
    <div className="space-y-4">
      <div className="grid gap-4 md:grid-cols-2">
        <SampleCard
          icon={<CalendarDays size={16} />}
          title="Events"
          text="Venue, speakers and date in one record. Drafts stay private until you publish."
        >
          <ul className="divide-y divide-hairline rounded-lg border border-hairline text-body-sm">
            {[
              ["Technical talk", "Published"],
              ["Branch orientation", "Draft"],
              ["Workshop series", "Draft"],
            ].map(([name, status]) => (
              <li
                key={name}
                className="flex items-center justify-between px-3.5 py-2.5"
              >
                {name}
                <span
                  className={`rounded-md px-2 py-0.5 text-caption font-medium ${status === "Draft" ? "bg-canvas-soft text-ink-muted" : "bg-primary-soft text-primary"}`}
                >
                  {status}
                </span>
              </li>
            ))}
          </ul>
        </SampleCard>

        <SampleCard
          icon={<FileText size={16} />}
          title="Reports"
          text="Written in the app, then approved by the unit's faculty advisor. Authors cannot approve their own."
        >
          <ol className="space-y-2 text-body-sm">
            {[
              ["Draft", "Written by the secretary", false],
              ["Submitted", "Sent to the faculty advisor", false],
              ["Approved", "Signed off by the faculty advisor", true],
            ].map(([step, note, done]) => (
              <li
                key={step as string}
                className="flex items-center gap-3 rounded-lg border border-hairline px-3.5 py-2.5"
              >
                <span
                  className={`rounded-md px-2 py-0.5 text-caption font-medium ${done ? "bg-primary text-on-primary" : "bg-canvas-soft text-ink-secondary"}`}
                >
                  {step}
                </span>
                <span className="text-ink-secondary">{note}</span>
              </li>
            ))}
          </ol>
        </SampleCard>

        <SampleCard
          icon={<CheckSquare size={16} />}
          title="Tasks and boards"
          text="Work assigned to officers with due dates, followed on a board."
        >
          <div className="grid grid-cols-3 gap-2 text-body-sm">
            {[
              ["To do", ["Book the hall", "Send invites"]],
              ["In progress", ["Draft the report", "Print posters"]],
              ["Done", ["Confirm speaker", "Open form"]],
            ].map(([column, cards]) => (
              <div
                key={column as string}
                className="rounded-lg border border-hairline bg-canvas-soft p-2"
              >
                <p className="mb-2 text-caption font-medium text-ink-muted">
                  {column}
                </p>
                {(cards as string[]).map((card) => (
                  <p
                    key={card}
                    className="mb-1.5 rounded-md border border-hairline bg-surface px-2 py-2 text-caption leading-snug text-ink"
                  >
                    {card}
                  </p>
                ))}
              </div>
            ))}
          </div>
        </SampleCard>

        <SampleCard
          icon={<MessageSquare size={16} />}
          title="Chat"
          text="Channels and direct messages that stay inside the unit."
        >
          <div className="flex flex-col gap-2 rounded-lg border border-hairline bg-canvas-soft p-3 text-body-sm">
            <p className="text-caption font-medium text-ink-muted">
              # computer-society
            </p>
            <p className="w-fit max-w-[85%] rounded-lg rounded-bl-sm border border-hairline bg-surface px-3 py-2">
              Is the hall booked for Friday?
            </p>
            <p className="self-end w-fit max-w-[85%] rounded-lg rounded-br-sm bg-primary px-3 py-2 text-on-primary">
              Yes, confirmed.
            </p>
          </div>
        </SampleCard>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <div className="flex gap-3.5 rounded-xl border border-hairline bg-surface p-5">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary-soft text-primary">
            <FolderKanban size={16} />
          </span>
          <div>
            <h3 className="text-[16px] font-semibold">Projects</h3>
            <p className="mt-1 text-[15px] leading-relaxed text-ink-secondary">
              Sanctioned projects with their funding body, amount and status.
            </p>
          </div>
        </div>
        <div className="flex gap-3.5 rounded-xl border border-hairline bg-surface p-5">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary-soft text-primary">
            <Megaphone size={16} />
          </span>
          <div>
            <h3 className="text-[16px] font-semibold">Announcements</h3>
            <p className="mt-1 text-[15px] leading-relaxed text-ink-secondary">
              Post to a whole unit, or only to its officers.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function LandingPage() {
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  const { darkMode, toggleDarkMode } = useThemeStore();
  const entry = isAuthenticated ? "/dashboard" : "/login";
  const entryLabel = isAuthenticated ? "Open dashboard" : "Sign in";

  return (
    <div className="min-h-screen bg-canvas text-ink">
      <header className="sticky top-0 z-10 border-b border-hairline bg-canvas">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-4 sm:px-8">
          <Link to="/" className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary text-caption font-semibold text-on-primary">
              IE
            </span>
            <span className="text-body-sm font-semibold">IEEE Campus Hub</span>
          </Link>
          <nav className="flex items-center gap-1">
            <a
              href="#features"
              className="hidden rounded-md px-3 py-1.5 text-body-sm text-ink-secondary hover:bg-surface-hover hover:text-ink sm:block"
            >
              Features
            </a>
            <a
              href="#access"
              className="hidden rounded-md px-3 py-1.5 text-body-sm text-ink-secondary hover:bg-surface-hover hover:text-ink sm:block"
            >
              Access
            </a>
            <button
              type="button"
              onClick={toggleDarkMode}
              className="rounded-md p-2 text-ink-secondary hover:bg-surface-hover hover:text-ink"
              title="Toggle theme"
              aria-label="Toggle theme"
            >
              {darkMode ? <Sun size={16} /> : <Moon size={16} />}
            </button>
            <Link to={entry}>
              <Button size="sm">{entryLabel}</Button>
            </Link>
          </nav>
        </div>
      </header>

      <main>
        <section className="mx-auto max-w-6xl px-4 pb-14 pt-8 sm:px-8 sm:pt-12">
          <div className="grid items-start gap-6 lg:grid-cols-[1.25fr_1fr] lg:gap-12">
            <h1 className="text-balance text-[36px] font-semibold leading-[1.04] tracking-tight sm:text-[56px]">
              Access that ends when the{" "}
              <span className="text-primary">term</span> does.
            </h1>
            <div>
              <p className="text-[16px] leading-relaxed text-ink-secondary sm:text-[18px]">
                One workspace for every IEEE society, chapter and affinity
                group. Officers get access on the first day of their term and
                lose it on the last.
              </p>
              <div className="mt-5 flex flex-wrap items-center gap-2.5">
                <Link to={entry}>
                  <Button size="lg">{entryLabel}</Button>
                </Link>
                <a href="#access">
                  <Button size="lg" variant="secondary">
                    What each position opens
                  </Button>
                </a>
              </div>
              <p className="mt-3 text-body-sm text-ink-muted">
                Accounts are issued by your branch administrators.
              </p>
            </div>
          </div>
          <div className="mt-9">
            <TermBoard />
            <TermBoardCompact />
          </div>
        </section>

        <section
          id="features"
          className="border-t border-hairline bg-canvas-soft"
        >
          <div className="mx-auto max-w-6xl px-4 py-16 sm:px-8">
            <h2 className="text-[34px] font-semibold tracking-tight">
              One workspace per unit
            </h2>
            <p className="mt-2 max-w-2xl text-[16px] leading-relaxed text-ink-secondary">
              Each unit runs its year from its own space, separate from every
              other unit on campus.
            </p>
            <p className="mt-6 text-caption text-ink-muted">
              Sample screens, not real data.
            </p>
            <div className="mt-3">
              <Features />
            </div>
          </div>
        </section>

        <section id="access" className="border-t border-hairline">
          <div className="mx-auto max-w-6xl px-4 py-16 sm:px-8">
            <h2 className="text-[34px] font-semibold tracking-tight">
              Open it as a position
            </h2>
            <p className="mt-2 max-w-2xl text-[16px] leading-relaxed text-ink-secondary">
              Pick a position to see what that officer gets in their own unit.
              Officers of several units switch between them, and nobody approves
              their own appointment.
            </p>
            <div className="mt-8">
              <PositionLens />
            </div>
          </div>
        </section>

        <section className="border-t border-hairline bg-canvas-soft">
          <div className="mx-auto max-w-6xl px-4 py-16 sm:px-8">
            <h2 className="text-[34px] font-semibold tracking-tight">
              How a year runs
            </h2>
            <ol className="mt-8 grid overflow-hidden rounded-xl border border-hairline bg-surface sm:grid-cols-2 lg:grid-cols-4">
              {STEPS.map((step, index) => (
                <li
                  key={step.title}
                  className="border-b border-hairline p-5 last:border-b-0 sm:border-r lg:border-b-0 lg:last:border-r-0"
                >
                  <span className="font-mono text-[28px] font-semibold text-primary">
                    0{index + 1}
                  </span>
                  <h3 className="mt-3 text-[16px] font-semibold">
                    {step.title}
                  </h3>
                  <p className="mt-1.5 text-body-sm leading-relaxed text-ink-secondary">
                    {step.text}
                  </p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section className="border-t border-hairline">
          <div className="mx-auto max-w-6xl px-4 py-16 sm:px-8">
            <div className="rounded-2xl bg-primary px-6 py-12 text-center text-on-primary sm:px-12">
              <h2 className="mx-auto max-w-sm text-balance text-[34px] font-semibold tracking-tight">
                Run your unit&apos;s year here
              </h2>
              <p className="mx-auto mt-2 max-w-md text-body-sm opacity-90">
                Sign in with the account your branch gave you.
              </p>
              <Link
                to={entry}
                className="mt-6 inline-flex h-11 items-center rounded-lg bg-white px-7 text-body-sm font-semibold text-primary hover:bg-white/90"
              >
                {entryLabel}
              </Link>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-hairline">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-8 sm:px-8">
          <div className="flex items-center gap-2.5">
            <span className="flex h-7 w-7 items-center justify-center rounded-md bg-primary text-caption font-semibold text-on-primary">
              IE
            </span>
            <p className="text-body-sm text-ink-secondary">
              IEEE Campus Hub for student branches and engineering societies.
            </p>
          </div>
          <nav className="flex gap-5 text-body-sm text-ink-secondary">
            <a href="#features" className="hover:text-ink">
              Features
            </a>
            <a href="#access" className="hover:text-ink">
              Access
            </a>
            <Link to={entry} className="hover:text-ink">
              {entryLabel}
            </Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}
