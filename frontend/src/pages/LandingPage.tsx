import { useState } from "react";
import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import {
  ArrowRight,
  CalendarDays,
  Check,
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
  ended: "bg-hairline text-ink",
  pending:
    "border border-dashed border-primary bg-primary-soft text-primary dark:text-accent-sky",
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
function TermBoardCompact() {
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

function PositionLens() {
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

type ModuleKey =
  "events" | "reports" | "tasks" | "chat" | "announcements" | "projects";

const MODULES: {
  key: ModuleKey;
  name: string;
  icon: ReactNode;
  text: string;
  features: string[];
}[] = [
  {
    key: "events",
    name: "Events",
    icon: <CalendarDays size={20} />,
    text: "Plan an event once and keep everything about it in one record.",
    features: [
      "Venue, speakers, date and description in one place",
      "Drafts stay private until you publish",
      "Shown on the unit calendar automatically",
    ],
  },
  {
    key: "reports",
    name: "Reports",
    icon: <FileText size={20} />,
    text: "Write the report in the app and send it to your faculty advisor.",
    features: [
      "Written next to the event it describes",
      "Approved by the unit's faculty advisor",
      "Authors cannot approve their own report",
    ],
  },
  {
    key: "tasks",
    name: "Tasks and boards",
    icon: <CheckSquare size={20} />,
    text: "Hand out work to officers and follow it from start to finish.",
    features: [
      "Assign a task to an officer with a due date",
      "List and board views of the same work",
      "A personal My Tasks page for each officer",
    ],
  },
  {
    key: "chat",
    name: "Chat",
    icon: <MessageSquare size={20} />,
    text: "Channels and direct messages that stay inside the unit.",
    features: [
      "Channels for the unit and for each project",
      "Direct messages between officers",
      "Only people in the unit can read them",
    ],
  },
  {
    key: "announcements",
    name: "Announcements",
    icon: <Megaphone size={20} />,
    text: "Tell the whole unit something, or only its officers.",
    features: [
      "Post to everyone in the unit or to officers only",
      "Pin the ones that matter this week",
      "Branch-wide announcements reach every unit",
    ],
  },
  {
    key: "projects",
    name: "Projects",
    icon: <FolderKanban size={20} />,
    text: "Keep sanctioned projects and their funding in one list.",
    features: [
      "Funding body, amount and status for each project",
      "Link events and reports to the project",
      "Filter by status and category",
    ],
  },
];

const frame = "rounded-xl border border-hairline bg-surface";

function Pill({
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

function ModulePanel({ module }: { module: ModuleKey }) {
  if (module === "events") {
    return (
      <ul className={`${frame} divide-y divide-hairline`}>
        {[
          ["Technical talk", "12 Feb, Seminar hall", "Published"],
          ["Branch orientation", "3 Mar, Auditorium", "Draft"],
          ["Workshop series", "21 Mar, Lab 2", "Draft"],
        ].map(([name, meta, status]) => (
          <li
            key={name}
            className="flex items-center justify-between gap-3 px-4 py-3.5"
          >
            <div>
              <p className="text-body-sm font-medium">{name}</p>
              <p className="text-caption text-ink-muted">{meta}</p>
            </div>
            <Pill tone={status === "Draft" ? "muted" : "primary"}>
              {status}
            </Pill>
          </li>
        ))}
      </ul>
    );
  }
  if (module === "reports") {
    return (
      <div className={`${frame} p-4`}>
        <p className="text-body-sm font-medium">Report: Technical talk</p>
        <ol className="mt-4 space-y-3">
          {[
            ["Draft", "Written by the secretary", true],
            ["Submitted", "Sent to the faculty advisor", true],
            ["Approved", "Waiting for the faculty advisor", false],
          ].map(([step, note, done]) => (
            <li key={step as string} className="flex items-center gap-3">
              <span
                className={`flex h-6 w-6 items-center justify-center rounded-full text-caption ${done ? "bg-primary text-on-primary" : "border border-dashed border-hairline text-ink-faint"}`}
              >
                {done ? <Check size={13} /> : ""}
              </span>
              <div>
                <p className="text-body-sm font-medium">{step}</p>
                <p className="text-caption text-ink-muted">{note}</p>
              </div>
            </li>
          ))}
        </ol>
      </div>
    );
  }
  if (module === "tasks") {
    return (
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
        {[
          ["To do", ["Book the hall", "Send invites"]],
          ["In progress", ["Draft the report", "Print posters"]],
          ["Done", ["Confirm speaker"]],
        ].map(([column, cards]) => (
          <div
            key={column as string}
            className="rounded-xl border border-hairline bg-canvas-soft p-2"
          >
            <p className="mb-2 px-1 text-caption font-medium text-ink-muted">
              {column}
            </p>
            {(cards as string[]).map((card) => (
              <p
                key={card}
                className="mb-2 rounded-lg border border-hairline bg-surface px-2.5 py-2.5 text-body-sm"
              >
                {card}
              </p>
            ))}
          </div>
        ))}
      </div>
    );
  }
  if (module === "chat") {
    return (
      <div className={`${frame} flex flex-col gap-2.5 p-4 text-body-sm`}>
        <p className="text-caption font-medium text-ink-muted">
          # computer-society
        </p>
        <p className="w-fit max-w-[85%] rounded-xl rounded-bl-sm border border-hairline bg-canvas-soft px-3.5 py-2.5">
          Is the hall booked for Friday?
        </p>
        <p className="w-fit max-w-[85%] self-end rounded-xl rounded-br-sm bg-primary px-3.5 py-2.5 text-on-primary">
          Yes, confirmed.
        </p>
        <p className="w-fit max-w-[85%] rounded-xl rounded-bl-sm border border-hairline bg-canvas-soft px-3.5 py-2.5">
          I will send the poster tonight.
        </p>
      </div>
    );
  }
  if (module === "announcements") {
    return (
      <ul className={`${frame} divide-y divide-hairline`}>
        {[
          ["Orientation moved to the auditorium", "Everyone"],
          ["Officer meeting on Thursday", "Officers only"],
        ].map(([title, audience]) => (
          <li key={title} className="px-4 py-3.5">
            <p className="text-body-sm font-medium">{title}</p>
            <div className="mt-1.5">
              <Pill tone={audience === "Everyone" ? "primary" : "muted"}>
                {audience}
              </Pill>
            </div>
          </li>
        ))}
      </ul>
    );
  }
  return (
    <div className={`${frame} overflow-hidden`}>
      <div className="grid grid-cols-[1fr_auto] bg-canvas-soft px-4 py-2 text-caption font-medium text-ink-muted">
        <span>Project</span>
        <span>Status</span>
      </div>
      {[
        ["Student scholarship", "Awarded"],
        ["Robotics workshop kit", "Proposed"],
      ].map(([name, status]) => (
        <div
          key={name}
          className="grid grid-cols-[1fr_auto] items-center border-t border-hairline px-4 py-3.5 text-body-sm"
        >
          {name}
          <Pill tone={status === "Awarded" ? "primary" : "muted"}>
            {status}
          </Pill>
        </div>
      ))}
    </div>
  );
}

function HeroApp() {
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

function Modules() {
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

const BEFORE_AFTER: { before: string; after: string }[] = [
  {
    before: "Officer lists kept in spreadsheets",
    after: "Officers appointed for a dated term, approved by the advisor",
  },
  {
    before: "Reports sent around by email",
    after: "Reports written and approved in the app",
  },
  {
    before: "Tasks lost in group chats",
    after: "Tasks assigned with a due date and an owner",
  },
  {
    before: "Everyone sees everything, or nothing",
    after: "Each unit sees only its own workspace",
  },
];

export default function LandingPage() {
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  const { darkMode, toggleDarkMode } = useThemeStore();
  const entry = isAuthenticated ? "/dashboard" : "/login";
  const entryLabel = isAuthenticated ? "Open dashboard" : "Sign in";
  const glow =
    "bg-[radial-gradient(ellipse_70%_60%_at_50%_0%,rgba(0,98,155,0.16),transparent_70%)]";

  return (
    <div className="min-h-screen bg-canvas text-ink">
      <header className="sticky top-0 z-10 border-b border-hairline bg-canvas/90 backdrop-blur-sm">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-8">
          <Link to="/" className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary text-body-sm font-semibold text-on-primary">
              IE
            </span>
            <span className="text-[16px] font-semibold">IEEE Campus Hub</span>
          </Link>
          <nav className="hidden items-center gap-1 md:flex">
            {[
              ["Features", "#features"],
              ["Access", "#access"],
              ["Why a hub", "#why"],
            ].map(([label, href]) => (
              <a
                key={href}
                href={href}
                className="rounded-full px-4 py-2 text-body-sm text-ink-secondary hover:bg-surface-hover hover:text-ink"
              >
                {label}
              </a>
            ))}
          </nav>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={toggleDarkMode}
              className="rounded-full p-2.5 text-ink-secondary hover:bg-surface-hover hover:text-ink"
              title="Toggle theme"
              aria-label="Toggle theme"
            >
              {darkMode ? <Sun size={16} /> : <Moon size={16} />}
            </button>
            <Link
              to={entry}
              className="inline-flex h-10 items-center rounded-full bg-primary px-5 text-body-sm font-semibold text-on-primary hover:opacity-90"
            >
              {entryLabel}
            </Link>
          </div>
        </div>
      </header>

      <main>
        <section className={glow}>
          <div className="mx-auto max-w-6xl px-4 pb-8 pt-6 text-center sm:px-8 sm:pb-12 sm:pt-14">
            <h1 className="mx-auto max-w-4xl text-balance text-[34px] font-bold leading-[1.08] tracking-tight sm:text-[56px]">
              Your branch&apos;s work,{" "}
              <span className="text-primary">one workspace per unit</span>
            </h1>
            <p className="mx-auto mt-3 max-w-2xl text-[16px] leading-relaxed text-ink-secondary sm:mt-4 sm:text-[19px]">
              Events, reports, tasks and chat for every IEEE society, chapter
              and affinity group, with access that follows each officer&apos;s
              term.
            </p>
            <div className="mt-5 flex flex-wrap items-center justify-center gap-3 sm:mt-6">
              <Link
                to={entry}
                className="inline-flex h-11 items-center gap-2 rounded-full bg-primary px-6 text-[15px] font-semibold text-on-primary hover:opacity-90 sm:h-12 sm:px-7"
              >
                {entryLabel}
                <ArrowRight size={16} />
              </Link>
              <a
                href="#features"
                className="inline-flex h-11 items-center rounded-full border border-ink-faint bg-surface px-6 text-[15px] font-semibold hover:bg-surface-hover sm:h-12 sm:px-7"
              >
                See how it works
              </a>
            </div>
            <p className="mt-2.5 text-body-sm text-ink-muted sm:mt-3">
              Accounts are issued by your branch administrators.
            </p>
            <div className="mt-6 text-left sm:mt-8">
              <HeroApp />
            </div>
          </div>
        </section>

        <section id="features" className="scroll-mt-16">
          <div className="mx-auto max-w-6xl px-4 py-10 sm:px-8 sm:py-20">
            <h2 className="text-center text-[28px] font-bold tracking-tight sm:text-[44px]">
              Everything a <span className="text-primary">unit</span> needs
            </h2>
            <p className="mx-auto mt-2.5 max-w-xl text-center text-[15px] text-ink-secondary sm:mt-3 sm:text-[16px]">
              Each module works on its own or together with the rest of the
              unit&apos;s workspace.
            </p>
            <div className="mt-6 sm:mt-10">
              <Modules />
            </div>
          </div>
        </section>

        <section
          id="access"
          className="scroll-mt-16 border-t border-hairline bg-canvas-soft"
        >
          <div className="mx-auto max-w-6xl px-4 py-10 sm:px-8 sm:py-20">
            <h2 className="text-center text-[28px] font-bold tracking-tight sm:text-[44px]">
              Access that ends when the{" "}
              <span className="text-primary">term</span> does
            </h2>
            <p className="mx-auto mt-2.5 max-w-2xl text-center text-[15px] text-ink-secondary sm:mt-3 sm:text-[16px]">
              Officers are appointed for a dated term and approved by the
              faculty advisor. When the term ends, so does their access.
            </p>
            <div className="mt-6 sm:mt-10">
              <TermBoard />
              <TermBoardCompact />
            </div>
            <h3 className="mt-10 text-center text-[22px] font-semibold sm:mt-16 sm:text-[24px]">
              Open it as a position
            </h3>
            <p className="mx-auto mt-1.5 max-w-xl text-center text-[15px] text-ink-secondary sm:mt-2">
              Pick a position to see what that officer gets in their own unit.
              Officers of several units switch between them.
            </p>
            <div className="mt-4 sm:mt-6">
              <PositionLens />
            </div>
          </div>
        </section>

        <section id="why" className="scroll-mt-16 border-t border-hairline">
          <div className="mx-auto max-w-6xl px-4 py-10 sm:px-8 sm:py-20">
            <h2 className="text-center text-[28px] font-bold tracking-tight sm:text-[44px]">
              Replace the paper trail
            </h2>
            <div className="mt-6 overflow-hidden rounded-2xl border border-hairline sm:mt-10">
              <div className="grid grid-cols-2 bg-canvas-soft text-body-sm font-semibold">
                <p className="px-3.5 py-2.5 text-ink-muted sm:px-5 sm:py-3">
                  Before
                </p>
                <p className="px-3.5 py-2.5 text-primary sm:px-5 sm:py-3">
                  With the hub
                </p>
              </div>
              {BEFORE_AFTER.map((row) => (
                <div
                  key={row.before}
                  className="grid grid-cols-2 border-t border-hairline"
                >
                  <p className="px-3.5 py-3 text-[14px] text-ink-secondary sm:px-5 sm:py-4 sm:text-[15px]">
                    {row.before}
                  </p>
                  <p className="flex gap-2 border-l border-hairline px-3.5 py-3 text-[14px] font-medium sm:gap-2.5 sm:px-5 sm:py-4 sm:text-[15px]">
                    <Check size={17} className="mt-0.5 shrink-0 text-primary" />
                    {row.after}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className={`border-t border-hairline ${glow}`}>
          <div className="mx-auto max-w-3xl px-4 py-12 text-center sm:px-8 sm:py-24">
            <h2 className="text-balance text-[28px] font-bold tracking-tight sm:text-[48px]">
              Run your unit&apos;s year in one place
            </h2>
            <p className="mt-2.5 text-[15px] text-ink-secondary sm:mt-3 sm:text-[16px]">
              Sign in with the account your branch gave you.
            </p>
            <Link
              to={entry}
              className="mt-5 inline-flex h-11 items-center gap-2 rounded-full bg-primary px-7 text-[15px] font-semibold text-on-primary hover:opacity-90 sm:mt-8 sm:h-12 sm:px-8"
            >
              {entryLabel}
              <ArrowRight size={16} />
            </Link>
          </div>
        </section>
      </main>

      <footer className="border-t border-hairline bg-canvas-soft">
        <div className="mx-auto grid max-w-6xl gap-6 px-4 py-8 sm:gap-8 sm:px-8 sm:py-12 md:grid-cols-[2fr_1fr_1fr]">
          <div>
            <div className="flex items-center gap-2.5">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary text-body-sm font-semibold text-on-primary">
                IE
              </span>
              <span className="text-[16px] font-semibold">IEEE Campus Hub</span>
            </div>
            <p className="mt-3 max-w-xs text-body-sm text-ink-secondary">
              A workspace for student branches and engineering societies.
            </p>
          </div>
          <div>
            <p className="text-caption font-semibold tracking-wide text-ink-muted">
              PRODUCT
            </p>
            <ul className="mt-3 space-y-2 text-body-sm text-ink-secondary">
              <li>
                <a href="#features" className="hover:text-ink">
                  Features
                </a>
              </li>
              <li>
                <a href="#access" className="hover:text-ink">
                  Access
                </a>
              </li>
              <li>
                <a href="#why" className="hover:text-ink">
                  Why a hub
                </a>
              </li>
            </ul>
          </div>
          <div>
            <p className="text-caption font-semibold tracking-wide text-ink-muted">
              ACCOUNT
            </p>
            <ul className="mt-3 space-y-2 text-body-sm text-ink-secondary">
              <li>
                <Link to={entry} className="hover:text-ink">
                  {entryLabel}
                </Link>
              </li>
            </ul>
          </div>
        </div>
      </footer>
    </div>
  );
}
