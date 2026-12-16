import { Fragment } from "react";
import { Link, useLocation } from "react-router-dom";
import { Sun, Moon, Menu, ChevronRight } from "lucide-react";
import { useThemeStore } from "@/store/themeStore";

interface HeaderProps {
  onMenuClick?: () => void;
}

const ROUTE_LABELS: Record<string, string> = {
  dashboard: "Dashboard",
  tasks: "My Tasks",
  calendar: "Calendar",
  events: "Events",
  projects: "Projects",
  reports: "Reports",
  "ai-audit": "AI Audit",
  community: "Chat",
  channels: "Channels",
  boards: "Boards",
  announcements: "Announcements",
  societies: "Societies",
  opportunities: "Opportunities",
  officers: "Officers",
  admin: "Admin",
  users: "Users & roles",
  profile: "Profile",
  "change-password": "Change password",
  new: "New",
  edit: "Edit",
};

function formatSegment(segment: string): string {
  if (ROUTE_LABELS[segment]) return ROUTE_LABELS[segment];
  return decodeURIComponent(segment).replace(/-/g, " ");
}

export default function Header({ onMenuClick }: HeaderProps) {
  const { darkMode, toggleDarkMode } = useThemeStore();
  const { pathname } = useLocation();

  const segments = pathname.split("/").filter(Boolean);
  const crumbs = segments.map((seg, idx) => ({
    label: formatSegment(seg),
    to: "/" + segments.slice(0, idx + 1).join("/"),
    isLast: idx === segments.length - 1,
  }));

  return (
    <header className="h-12 flex items-center justify-between px-4 border-b border-hairline bg-surface flex-shrink-0">
      <div className="flex items-center gap-2 min-w-0">
        <button
          type="button"
          onClick={onMenuClick}
          className="p-1.5 -ml-1.5 rounded-md hover:bg-surface-hover text-ink-secondary lg:hidden"
          aria-label="Open menu"
        >
          <Menu size={18} />
        </button>

        <nav
          aria-label="Breadcrumb"
          className="flex items-center gap-1.5 min-w-0"
        >
          {crumbs.length === 0 ? (
            <span className="text-body-sm font-medium text-ink">Dashboard</span>
          ) : (
            crumbs.map((crumb, idx) => (
              <Fragment key={crumb.to}>
                {idx > 0 && (
                  <ChevronRight
                    size={14}
                    className="text-ink-faint flex-shrink-0"
                  />
                )}
                {crumb.isLast ? (
                  <span className="text-body-sm font-medium text-ink truncate capitalize">
                    {crumb.label}
                  </span>
                ) : (
                  <Link
                    to={crumb.to}
                    className="text-body-sm text-ink-muted hover:text-ink truncate capitalize"
                  >
                    {crumb.label}
                  </Link>
                )}
              </Fragment>
            ))
          )}
        </nav>
      </div>

      <button
        type="button"
        onClick={toggleDarkMode}
        className="p-1.5 rounded-md hover:bg-surface-hover text-ink-secondary"
        title={darkMode ? "Switch to light mode" : "Switch to dark mode"}
        aria-label="Toggle theme"
      >
        {darkMode ? <Sun size={16} /> : <Moon size={16} />}
      </button>
    </header>
  );
}
