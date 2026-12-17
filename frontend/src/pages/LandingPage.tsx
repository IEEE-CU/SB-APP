import { Link } from "react-router-dom";
import {
  Building2,
  CalendarDays,
  CheckSquare,
  FileText,
  FolderKanban,
  Megaphone,
  MessageSquare,
  Moon,
  ShieldCheck,
  Sun,
  UserCheck,
  Users,
} from "lucide-react";
import type { ReactNode } from "react";
import { useAuthStore } from "@/store/authStore";
import { useThemeStore } from "@/store/themeStore";
import Button from "@/components/ui/Button";

const FEATURES: {
  icon: ReactNode;
  title: string;
  text: string;
  wide?: boolean;
}[] = [
  {
    icon: <CalendarDays size={18} />,
    title: "Events",
    text: "Plan an event with its venue, speakers and date, then see it on the shared calendar. Drafts stay private until you publish.",
    wide: true,
  },
  {
    icon: <FileText size={18} />,
    title: "Reports",
    text: "Write reports in the app. Each unit's faculty advisor approves them.",
    wide: true,
  },
  {
    icon: <FolderKanban size={18} />,
    title: "Projects",
    text: "Track sanctioned projects, their funding body and status.",
  },
  {
    icon: <CheckSquare size={18} />,
    title: "Tasks and boards",
    text: "Assign work to officers with due dates and follow it on a board.",
  },
  {
    icon: <MessageSquare size={18} />,
    title: "Chat",
    text: "Channels and direct messages for each unit.",
  },
  {
    icon: <Megaphone size={18} />,
    title: "Announcements",
    text: "Post to a whole unit or only to its officers.",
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

const ACCESS: { icon: ReactNode; title: string; text: string }[] = [
  {
    icon: <Building2 size={18} />,
    title: "Your units only",
    text: "A Computer Society officer sees the Computer Society and nothing else. Officers of several units switch between them.",
  },
  {
    icon: <UserCheck size={18} />,
    title: "Access follows the term",
    text: "Access comes from the position an officer holds for a dated term. When the term ends, so does the access.",
  },
  {
    icon: <ShieldCheck size={18} />,
    title: "Approved by the advisor",
    text: "A chair reports a new officer, and the unit's faculty advisor approves. Nobody approves their own appointment.",
  },
];

const MATRIX_COLUMNS = [
  "Events",
  "Reports",
  "Finance",
  "Announcements",
  "Chat",
  "Officers",
];
const MATRIX: [string, string[]][] = [
  ["Chair", ["Manage", "Manage", "Manage", "Manage", "Manage", "Manage"]],
  ["Chair Elect", ["Manage", "Edit", "View", "Manage", "Manage", "View"]],
  ["Secretary", ["Manage", "Edit", "-", "Manage", "Manage", "View"]],
  ["Treasurer", ["View", "View", "Manage", "View", "Post", "View"]],
  ["Webmaster", ["Edit", "-", "-", "Manage", "Manage", "View"]],
  ["Member", ["View", "-", "-", "View", "Post", "-"]],
];

const NAV = [
  "Dashboard",
  "My Tasks",
  "Calendar",
  "Events",
  "Projects",
  "Reports",
  "Chat",
];

const cellClass = (value: string) =>
  value === "Manage"
    ? "bg-primary-soft text-primary font-medium"
    : value === "-"
      ? "text-ink-faint"
      : "text-ink-secondary";

export default function LandingPage() {
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  const { darkMode, toggleDarkMode } = useThemeStore();
  const entry = isAuthenticated ? "/dashboard" : "/login";
  const entryLabel = isAuthenticated ? "Open dashboard" : "Sign in";

  return (
    <div className="min-h-screen bg-canvas text-ink">
      <header className="sticky top-0 z-10 border-b border-hairline bg-canvas">
        <div className="mx-auto flex h-12 max-w-5xl items-center justify-between px-4">
          <Link to="/" className="flex items-center gap-2">
            <span className="flex h-7 w-7 items-center justify-center rounded-md bg-primary text-caption font-semibold text-on-primary">
              IE
            </span>
            <span className="text-body-sm font-semibold">IEEE Campus Hub</span>
          </Link>
          <nav className="flex items-center gap-1">
            <a
              href="#features"
              className="hidden rounded-md px-2.5 py-1.5 text-body-sm text-ink-secondary hover:bg-surface-hover hover:text-ink sm:block"
            >
              Features
            </a>
            <a
              href="#access"
              className="hidden rounded-md px-2.5 py-1.5 text-body-sm text-ink-secondary hover:bg-surface-hover hover:text-ink sm:block"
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
        <section className="mx-auto max-w-5xl px-4 pt-14 text-center sm:pt-20">
          <p className="mx-auto w-fit rounded-full border border-hairline bg-canvas-soft px-3 py-1 text-caption text-ink-secondary">
            For student branches and their societies
          </p>
          <h1 className="mx-auto mt-5 max-w-3xl text-[34px] font-semibold leading-[1.1] tracking-tight sm:text-[52px]">
            One workspace for every IEEE unit on campus
          </h1>
          <p className="mx-auto mt-5 max-w-2xl text-body leading-relaxed text-ink-secondary sm:text-[17px]">
            Events, projects, reports, tasks and chat for each society, chapter
            and affinity group, with access that follows the officer&apos;s
            term.
          </p>
          <div className="mt-7 flex flex-wrap items-center justify-center gap-2">
            <Link to={entry}>
              <Button size="lg">{entryLabel}</Button>
            </Link>
            <a href="#features">
              <Button size="lg" variant="secondary">
                See what is inside
              </Button>
            </a>
          </div>
          <p className="mt-3 text-caption text-ink-muted">
            Accounts are issued by your branch administrators.
          </p>
        </section>

        <section className="mx-auto max-w-5xl px-4 pb-16 pt-10 sm:pt-14">
          <div
            className="overflow-hidden rounded-xl border border-hairline bg-surface shadow-modal"
            aria-label="Sample of the app"
          >
            <div className="flex items-center gap-1.5 border-b border-hairline bg-canvas-soft px-3 py-2">
              <span className="h-2.5 w-2.5 rounded-full bg-hairline" />
              <span className="h-2.5 w-2.5 rounded-full bg-hairline" />
              <span className="h-2.5 w-2.5 rounded-full bg-hairline" />
              <span className="ml-3 text-caption text-ink-muted">
                Sample screen, not real data
              </span>
            </div>
            <div className="grid sm:grid-cols-[180px_1fr]">
              <aside className="hidden border-r border-hairline bg-canvas-soft p-3 sm:block">
                <div className="mb-3 rounded-md border border-hairline bg-surface px-2.5 py-1.5 text-caption">
                  Computer Society
                </div>
                <ul className="space-y-0.5">
                  {NAV.map((item) => (
                    <li
                      key={item}
                      className={`rounded-md px-2.5 py-1.5 text-caption ${
                        item === "Events"
                          ? "bg-primary-soft font-medium text-primary"
                          : "text-ink-secondary"
                      }`}
                    >
                      {item}
                    </li>
                  ))}
                </ul>
              </aside>
              <div className="p-4 text-left">
                <div className="flex items-center justify-between">
                  <p className="text-section">Events</p>
                  <span className="rounded-md bg-primary px-2.5 py-1 text-caption font-medium text-on-primary">
                    New event
                  </span>
                </div>
                <div className="mt-3 overflow-hidden rounded-md border border-hairline">
                  {[
                    ["Technical talk", "Workshop", "Published"],
                    ["Branch orientation", "Social Event", "Draft"],
                    ["Project showcase", "Competition", "Draft"],
                  ].map(([title, type, status]) => (
                    <div
                      key={title}
                      className="flex items-center justify-between gap-3 border-b border-hairline px-3 py-2.5 last:border-b-0"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-body-sm font-medium">
                          {title}
                        </p>
                        <p className="text-caption text-ink-muted">{type}</p>
                      </div>
                      <span
                        className={`rounded-md px-2 py-0.5 text-caption ${
                          status === "Published"
                            ? "bg-primary-soft text-primary"
                            : "bg-canvas-soft text-ink-muted"
                        }`}
                      >
                        {status}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </section>

        <section
          id="features"
          className="border-t border-hairline bg-canvas-soft"
        >
          <div className="mx-auto max-w-5xl px-4 py-14">
            <h2 className="text-[26px] font-semibold tracking-tight">
              What is inside
            </h2>
            <p className="mt-1 text-body-sm text-ink-muted">
              Everything a unit needs to run its year, in one place.
            </p>
            <div className="mt-7 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {FEATURES.map((feature) => (
                <div
                  key={feature.title}
                  className={`rounded-xl border border-hairline bg-surface p-5 ${
                    feature.wide ? "lg:col-span-2" : ""
                  }`}
                >
                  <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary-soft text-primary">
                    {feature.icon}
                  </span>
                  <h3 className="mt-4 text-[16px] font-semibold">
                    {feature.title}
                  </h3>
                  <p className="mt-1.5 text-body-sm leading-relaxed text-ink-secondary">
                    {feature.text}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="border-t border-hairline">
          <div className="mx-auto max-w-5xl px-4 py-14">
            <h2 className="text-[26px] font-semibold tracking-tight">
              How a year runs
            </h2>
            <ol className="mt-7 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {STEPS.map((step, index) => (
                <li key={step.title} className="relative">
                  <span className="flex h-8 w-8 items-center justify-center rounded-full bg-primary text-body-sm font-semibold text-on-primary">
                    {index + 1}
                  </span>
                  <h3 className="mt-3 text-section">{step.title}</h3>
                  <p className="mt-1 text-body-sm leading-relaxed text-ink-secondary">
                    {step.text}
                  </p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section
          id="access"
          className="border-t border-hairline bg-canvas-soft"
        >
          <div className="mx-auto max-w-5xl px-4 py-14">
            <h2 className="text-[26px] font-semibold tracking-tight">
              Access that follows the position
            </h2>
            <p className="mt-1 text-body-sm text-ink-muted">
              Each person works only in the units they hold a position in.
            </p>
            <div className="mt-7 grid gap-6 md:grid-cols-3">
              {ACCESS.map((item) => (
                <div key={item.title} className="flex gap-3">
                  <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-primary-soft text-primary">
                    {item.icon}
                  </span>
                  <div>
                    <h3 className="text-section">{item.title}</h3>
                    <p className="mt-1 text-body-sm leading-relaxed text-ink-secondary">
                      {item.text}
                    </p>
                  </div>
                </div>
              ))}
            </div>

            <div className="mt-8 overflow-hidden rounded-xl border border-hairline bg-surface">
              <div className="flex items-center gap-2 border-b border-hairline px-4 py-3">
                <Users size={16} className="text-ink-muted" />
                <h3 className="text-section">Default access by position</h3>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[640px] text-left text-caption">
                  <thead>
                    <tr className="border-b border-hairline text-ink-muted">
                      <th className="px-4 py-2 font-medium">Position</th>
                      {MATRIX_COLUMNS.map((column) => (
                        <th key={column} className="px-3 py-2 font-medium">
                          {column}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {MATRIX.map(([position, cells]) => (
                      <tr
                        key={position}
                        className="border-b border-hairline last:border-b-0"
                      >
                        <th className="px-4 py-2 font-medium text-ink">
                          {position}
                        </th>
                        {cells.map((value, index) => (
                          <td key={index} className="px-3 py-2">
                            <span
                              className={`inline-block rounded px-1.5 py-0.5 ${cellClass(value)}`}
                            >
                              {value === "-" ? "None" : value}
                            </span>
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="border-t border-hairline px-4 py-3 text-caption text-ink-muted">
                Faculty advisors have full access to their unit and approve
                reports. The SB Branch Counselor and Local Advisory Committee
                can see every unit and change any of these defaults.
              </p>
            </div>
          </div>
        </section>

        <section className="border-t border-hairline">
          <div className="mx-auto max-w-5xl px-4 py-14">
            <div className="rounded-xl bg-primary px-6 py-10 text-center text-on-primary sm:px-10">
              <h2 className="text-[26px] font-semibold tracking-tight">
                Ready to run your unit&apos;s year?
              </h2>
              <p className="mx-auto mt-2 max-w-xl text-body-sm opacity-90">
                Sign in with the account your branch gave you.
              </p>
              <Link to={entry} className="mt-5 inline-block">
                <span className="inline-flex h-10 items-center rounded-md bg-white px-5 text-body-sm font-semibold text-primary hover:bg-white/90">
                  {entryLabel}
                </span>
              </Link>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-hairline">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-4 py-6">
          <p className="text-caption text-ink-muted">
            IEEE Campus Hub for student branches and engineering societies.
          </p>
          <Link to={entry}>
            <Button size="sm">{entryLabel}</Button>
          </Link>
        </div>
      </footer>
    </div>
  );
}
