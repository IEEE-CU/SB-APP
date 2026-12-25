import { type ReactNode } from "react";
import {
  CalendarDays,
  CheckSquare,
  FileText,
  FolderKanban,
  Megaphone,
  MessageSquare,
} from "lucide-react";

export const MONTHS = [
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

export type Level = "Manage" | "Edit" | "View" | "Post" | "None";
export const AREAS = [
  "Events",
  "Reports",
  "Finance",
  "Announcements",
  "Chat",
  "Officers",
] as const;

export const POSITIONS: {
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

export type Bar = {
  from: number;
  to: number;
  label: string;
  tone: "solid" | "ended" | "pending";
};
export const TERMS: { key: string; bars: Bar[] }[] = [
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

export const BAR_TONE: Record<Bar["tone"], string> = {
  solid: "bg-primary text-on-primary",
  ended: "bg-hairline text-ink",
  pending:
    "border border-dashed border-primary bg-primary-soft text-primary dark:text-accent-sky",
};

export const LEVEL_TONE: Record<Level, string> = {
  Manage: "bg-primary text-on-primary",
  Edit: "bg-primary-soft text-primary",
  Post: "bg-primary-soft text-primary",
  View: "border border-hairline bg-canvas-soft text-ink-secondary",
  None: "border border-dashed border-hairline text-ink-faint",
};

export const SIDEBAR: { label: string; area?: (typeof AREAS)[number] }[] = [
  { label: "Dashboard" },
  { label: "Events", area: "Events" },
  { label: "Reports", area: "Reports" },
  { label: "Finance", area: "Finance" },
  { label: "Announcements", area: "Announcements" },
  { label: "Chat", area: "Chat" },
  { label: "Officers", area: "Officers" },
];

export type ModuleKey =
  "events" | "reports" | "tasks" | "chat" | "announcements" | "projects";

export const MODULES: {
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

export const frame = "rounded-xl border border-hairline bg-surface";

export const BEFORE_AFTER: { before: string; after: string }[] = [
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
