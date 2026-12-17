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

const FEATURES: { icon: ReactNode; title: string; text: string }[] = [
  {
    icon: <CalendarDays size={18} />,
    title: "Events",
    text: "Plan an event with its venue, speakers and date, then see it on the shared calendar.",
  },
  {
    icon: <FolderKanban size={18} />,
    title: "Projects",
    text: "Track sanctioned projects, their funding body and status in one list.",
  },
  {
    icon: <FileText size={18} />,
    title: "Reports",
    text: "Write reports in the app. The unit's faculty advisor approves them.",
  },
  {
    icon: <CheckSquare size={18} />,
    title: "Tasks and boards",
    text: "Assign work to officers, set due dates and follow it on a board.",
  },
  {
    icon: <MessageSquare size={18} />,
    title: "Chat",
    text: "Channels and direct messages for each unit, kept inside the branch.",
  },
  {
    icon: <Megaphone size={18} />,
    title: "Announcements",
    text: "Post to a whole unit or only to its officers.",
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

const POSITIONS = [
  "Chair",
  "Chair Elect",
  "Secretary",
  "Joint Secretary",
  "Treasurer",
  "Webmaster",
  "Junior Webmaster",
  "Member",
  "Faculty Advisor",
  "SB Branch Counselor",
  "Local Advisory Committee",
];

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
        <section className="mx-auto grid max-w-5xl items-center gap-10 px-4 py-14 sm:py-20 lg:grid-cols-[1.1fr_1fr]">
          <div>
            <p className="text-caption font-medium text-primary">
              For student branches and their societies
            </p>
            <h1 className="mt-3 text-[32px] font-semibold leading-tight tracking-tight sm:text-[40px]">
              One workspace for every IEEE unit on campus
            </h1>
            <p className="mt-4 max-w-xl text-body leading-relaxed text-ink-secondary">
              Events, projects, reports, tasks and chat for each society,
              chapter and affinity group, with access that follows the
              officer&apos;s term.
            </p>
            <div className="mt-6 flex flex-wrap items-center gap-2">
              <Link to={entry}>
                <Button>{entryLabel}</Button>
              </Link>
              <a href="#features">
                <Button variant="secondary">See what is inside</Button>
              </a>
            </div>
            <p className="mt-3 text-caption text-ink-muted">
              Accounts are issued by your branch administrators.
            </p>
          </div>

          <div
            className="rounded-lg border border-hairline bg-surface"
            aria-label="Example of how a person's access is written"
          >
            <div className="flex items-center justify-between border-b border-hairline px-4 py-2.5">
              <span className="text-body-sm font-semibold">Positions</span>
              <span className="text-caption text-ink-muted">Example</span>
            </div>
            <ul className="divide-y divide-hairline">
              {[
                ["cs-chair", "Computer Society", "Everything in the unit"],
                [
                  "cs-secretary",
                  "Computer Society",
                  "Events, reports, attendance",
                ],
                ["cs-treasurer", "Computer Society", "Money and budgets"],
                [
                  "cs-webmaster",
                  "Computer Society",
                  "Announcements, chat, event pages",
                ],
              ].map(([key, unit, can]) => (
                <li
                  key={key}
                  className="flex items-center justify-between gap-3 px-4 py-2.5"
                >
                  <div className="min-w-0">
                    <p className="truncate font-mono text-caption text-primary">
                      {key}
                    </p>
                    <p className="truncate text-caption text-ink-muted">
                      {unit}
                    </p>
                  </div>
                  <p className="text-right text-caption text-ink-secondary">
                    {can}
                  </p>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section
          id="features"
          className="border-t border-hairline bg-canvas-soft"
        >
          <div className="mx-auto max-w-5xl px-4 py-12">
            <h2 className="text-title">What is inside</h2>
            <p className="mt-1 text-body-sm text-ink-muted">
              Everything a unit needs to run its year, in one place.
            </p>
            <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {FEATURES.map((feature) => (
                <div
                  key={feature.title}
                  className="rounded-lg border border-hairline bg-surface p-4"
                >
                  <span className="flex h-8 w-8 items-center justify-center rounded-md bg-primary-soft text-primary">
                    {feature.icon}
                  </span>
                  <h3 className="mt-3 text-section">{feature.title}</h3>
                  <p className="mt-1 text-body-sm text-ink-secondary">
                    {feature.text}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section id="access" className="border-t border-hairline">
          <div className="mx-auto max-w-5xl px-4 py-12">
            <h2 className="text-title">Access that follows the position</h2>
            <p className="mt-1 text-body-sm text-ink-muted">
              Each person works only in the units they hold a position in.
            </p>
            <div className="mt-6 grid gap-6 md:grid-cols-3">
              {ACCESS.map((item) => (
                <div key={item.title} className="flex gap-3">
                  <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-primary-soft text-primary">
                    {item.icon}
                  </span>
                  <div>
                    <h3 className="text-section">{item.title}</h3>
                    <p className="mt-1 text-body-sm text-ink-secondary">
                      {item.text}
                    </p>
                  </div>
                </div>
              ))}
            </div>

            <div className="mt-8 rounded-lg border border-hairline bg-surface p-4">
              <div className="flex items-center gap-2">
                <Users size={16} className="text-ink-muted" />
                <h3 className="text-section">Positions</h3>
              </div>
              <div className="mt-3 flex flex-wrap gap-1.5">
                {POSITIONS.map((position) => (
                  <span
                    key={position}
                    className="rounded-md border border-hairline bg-canvas-soft px-2 py-1 text-caption text-ink-secondary"
                  >
                    {position}
                  </span>
                ))}
              </div>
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
