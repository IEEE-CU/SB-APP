import { Fragment } from "react";
import { Link, useLocation } from "react-router-dom";
import { Sun, Moon, Menu, ChevronRight } from "lucide-react";
import { useThemeStore } from "@/store/themeStore";
import { useBreadcrumbStore } from "@/store/breadcrumbStore";
import { useAuthStore } from "@/store/authStore";
import NotificationDrawer from "./NotificationDrawer";
import SearchButton from "@/components/search/SearchButton";

interface HeaderProps {
  onMenuClick?: () => void;
}

const ROUTE_LABELS: Record<string, string> = {
  dashboard: "Dashboard",
  tasks: "Tasks",
  "my-work": "My Work",
  calendar: "Calendar",
  events: "Events",
  projects: "Projects",
  reports: "Reports",
  "ai-audit": "AI Audit",
  community: "Chat",
  channels: "Channels",
  announcements: "Announcements",
  societies: "Societies",
  opportunities: "Opportunities",
  officers: "Officers",
  admin: "Admin",
  users: "Users & roles",
  profile: "Profile",
  notifications: "Notifications",
  "change-password": "Change password",
  new: "New",
  edit: "Edit",
};

const PARENT_FALLBACK_LABELS: Record<string, string> = {
  societies: "Society",
  events: "Event",
  projects: "Project",
  reports: "Report",
  announcements: "Announcement",
  users: "User",
  channels: "Channel",
};

const OBJECT_ID_PATTERN = /^[0-9a-fA-F]{24}$/;
const UUID_PATTERN =
  /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

function looksLikeDatabaseId(segment: string): boolean {
  return OBJECT_ID_PATTERN.test(segment) || UUID_PATTERN.test(segment);
}

function formatSegment(
  segment: string,
  prevSegment: string | undefined,
  segmentLabels: Record<string, string>,
): { label: string; isCustom: boolean } {
  const custom = segmentLabels[segment];
  if (custom) return { label: custom, isCustom: true };
  if (ROUTE_LABELS[segment])
    return { label: ROUTE_LABELS[segment], isCustom: true };
  if (looksLikeDatabaseId(segment)) {
    const fallback =
      (prevSegment && PARENT_FALLBACK_LABELS[prevSegment]) || "Details";
    return { label: fallback, isCustom: true };
  }
  return {
    label: decodeURIComponent(segment).replace(/-/g, " "),
    isCustom: false,
  };
}

export default function Header({ onMenuClick }: HeaderProps) {
  const { darkMode, toggleDarkMode } = useThemeStore();
  const segmentLabels = useBreadcrumbStore((s) => s.segmentLabels);
  const { pathname } = useLocation();
  const signedIn = useAuthStore((s) => !!s.token);

  const segments = pathname.split("/").filter(Boolean);
  const crumbs = segments.map((seg, idx) => {
    const { label, isCustom } = formatSegment(
      seg,
      idx > 0 ? segments[idx - 1] : undefined,
      segmentLabels,
    );
    return {
      label,
      isCustom,
      to: "/" + segments.slice(0, idx + 1).join("/"),
      isLast: idx === segments.length - 1,
    };
  });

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
                  <span
                    className={`text-body-sm font-medium text-ink truncate ${
                      crumb.isCustom ? "" : "capitalize"
                    }`}
                  >
                    {crumb.label}
                  </span>
                ) : (
                  <Link
                    to={crumb.to}
                    className={`text-body-sm text-ink-muted hover:text-ink truncate ${
                      crumb.isCustom ? "" : "capitalize"
                    }`}
                  >
                    {crumb.label}
                  </Link>
                )}
              </Fragment>
            ))
          )}
        </nav>
      </div>

      <div className="flex items-center gap-1 flex-shrink-0">
        {signedIn && <SearchButton />}
        {signedIn && <NotificationDrawer />}
        <button
          type="button"
          onClick={toggleDarkMode}
          className="p-1.5 rounded-md hover:bg-surface-hover text-ink-secondary"
          title={darkMode ? "Switch to light mode" : "Switch to dark mode"}
          aria-label="Toggle theme"
        >
          {darkMode ? <Sun size={16} /> : <Moon size={16} />}
        </button>
      </div>
    </header>
  );
}
