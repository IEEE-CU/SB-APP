import toast from "react-hot-toast";
import { NavLink, useNavigate } from "react-router-dom";
import {
  LayoutDashboard,
  Building2,
  Calendar,
  FolderKanban,
  LayoutGrid,
  FileText,
  Megaphone,
  NotebookPen,
  Route,
  ScrollText,
  ShieldCheck,
  Wallet,
  MessageCircle,
  Users,
  UserCheck,
  CheckSquare,
  Award,
  LogOut,
  PanelLeftClose,
  PanelLeftOpen,
  X,
} from "lucide-react";
import { useAuthStore } from "@/store/authStore";
import { useSocietyStore } from "@/store/societyStore";
import { usePermissions } from "@/hooks/usePermissions";
import { formatRoleKey } from "@/lib/format";
import SocietySwitcher from "./SocietySwitcher";
import CollapsibleChannelMenu from "./CollapsibleChannelMenu";

interface NavItem {
  to: string;
  icon: typeof LayoutDashboard;
  label: string;
  module: string | null;
  action?: string;
}

const homeItems: NavItem[] = [
  { to: "/dashboard", icon: LayoutDashboard, label: "Dashboard", module: null },
  { to: "/tasks", icon: CheckSquare, label: "My Tasks", module: null },
  { to: "/calendar", icon: Calendar, label: "Calendar", module: null },
];

const workspaceItems: NavItem[] = [
  { to: "/events", icon: Calendar, label: "Events", module: "events" },
  {
    to: "/projects",
    icon: FolderKanban,
    label: "Projects",
    module: "projects",
  },
  {
    to: "/boards",
    icon: LayoutGrid,
    label: "Boards",
    module: "community_hub",
  },
  { to: "/reports", icon: FileText, label: "Reports", module: "reports" },
  { to: "/finance", icon: Wallet, label: "Finance", module: "finance" },
  {
    to: "/roadmap",
    icon: Route,
    label: "Roadmap",
    module: "community_hub",
  },
  {
    to: "/notes",
    icon: NotebookPen,
    label: "Notes",
    module: "community_hub",
  },
  {
    to: "/community",
    icon: MessageCircle,
    label: "Chat",
    module: "community_hub",
  },
  {
    to: "/officers",
    icon: UserCheck,
    label: "Officers",
    module: "members",
    action: "view",
  },
];

const branchItems: NavItem[] = [
  {
    to: "/announcements",
    icon: Megaphone,
    label: "Announcements",
    module: "announcements",
  },
  { to: "/societies", icon: Building2, label: "Societies", module: null },
  { to: "/opportunities", icon: Award, label: "Opportunities", module: null },
];

const adminItems: NavItem[] = [
  { to: "/admin/users", icon: Users, label: "Users & roles", module: null },
  {
    to: "/admin/permissions",
    icon: ShieldCheck,
    label: "Permissions",
    module: null,
  },
  { to: "/admin/audit", icon: ScrollText, label: "Audit log", module: null },
];

interface SidebarProps {
  isOpen?: boolean;
  onClose?: () => void;
  collapsed?: boolean;
  onToggleCollapse?: () => void;
}

export default function Sidebar({
  isOpen = false,
  onClose,
  collapsed = false,
  onToggleCollapse,
}: SidebarProps) {
  const { user, userRole, userScope, logout } = useAuthStore();
  const { societies, activeSociety, activeSocietyId, units } =
    useSocietyStore();
  const { hasAccess, isSuperAdmin } = usePermissions();
  const navigate = useNavigate();

  const selectedUnit = units.find(
    (u) => (u.societyId ?? null) === (activeSocietyId ?? null),
  );
  const userSocietyShortName =
    societies.find((s) => s.id === (activeSocietyId ?? userScope?.societyId))
      ?.shortName || activeSociety?.shortName;
  const formattedRole =
    selectedUnit?.roleKey || formatRoleKey(userRole, userSocietyShortName);

  const canAccess = (module: string | null, action?: string) => {
    if (!module) return true;
    return hasAccess(module, action ?? "read");
  };

  const handleLogout = async () => {
    try {
      await logout();
      void navigate("/login");
    } catch {
      toast.error("Could not sign out. Check your connection and try again.");
    }
  };

  const linkClass = ({ isActive }: { isActive: boolean }) =>
    `flex items-center gap-2.5 h-8 rounded-md text-body-sm select-none ${
      collapsed ? "justify-center px-0" : "px-2.5"
    } ${
      isActive
        ? "bg-primary-soft text-primary font-medium"
        : "text-ink-secondary hover:bg-surface-hover hover:text-ink"
    }`;

  const renderGroup = (title: string, items: NavItem[]) => {
    const visible = items.filter((item) => canAccess(item.module, item.action));
    if (visible.length === 0) return null;

    return (
      <div className="flex flex-col gap-0.5">
        {!collapsed && (
          <p className="px-2.5 pt-2 pb-1 text-caption font-medium text-ink-muted">
            {title}
          </p>
        )}
        {visible.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.to === "/dashboard"}
            onClick={() => onClose?.()}
            title={collapsed ? item.label : undefined}
            className={linkClass}
          >
            <item.icon size={16} className="flex-shrink-0" />
            {!collapsed && <span className="truncate">{item.label}</span>}
          </NavLink>
        ))}
      </div>
    );
  };

  return (
    <aside
      className={`fixed lg:static inset-y-0 left-0 z-50 flex flex-col bg-canvas-soft border-r border-hairline flex-shrink-0 ${
        collapsed ? "w-14" : "w-[240px]"
      } ${isOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0"}`}
    >
      {/* Top: Brand + Collapse / Mobile Close */}
      <div
        className={`h-12 flex items-center border-b border-hairline px-3 flex-shrink-0 ${
          collapsed ? "justify-center" : "justify-between"
        }`}
      >
        {!collapsed && (
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-6 h-6 rounded-sm bg-primary text-on-primary flex items-center justify-center text-[10px] font-semibold flex-shrink-0">
              IE
            </span>
            <span className="text-body-sm font-semibold text-ink truncate">
              IEEE Hub
            </span>
          </div>
        )}
        {onToggleCollapse && (
          <button
            type="button"
            onClick={onToggleCollapse}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            className="hidden lg:inline-flex p-1.5 rounded-md text-ink-muted hover:text-ink hover:bg-surface-hover"
          >
            {collapsed ? (
              <PanelLeftOpen size={16} />
            ) : (
              <PanelLeftClose size={16} />
            )}
          </button>
        )}
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close menu"
            className="lg:hidden p-1.5 rounded-md text-ink-muted hover:text-ink hover:bg-surface-hover"
          >
            <X size={16} />
          </button>
        )}
      </div>

      {/* Workspace (Society) Switcher */}
      <div className="p-2.5 border-b border-hairline">
        <SocietySwitcher compact={collapsed} />
      </div>

      {/* Navigation */}
      <nav className="flex-1 overflow-y-auto no-scrollbar px-2 py-2 flex flex-col gap-3">
        {renderGroup("Home", homeItems)}
        {renderGroup("Workspace", workspaceItems)}

        {!collapsed && (
          <div className="px-0.5 pt-1 border-t border-hairline">
            <CollapsibleChannelMenu />
          </div>
        )}

        {renderGroup("Branch", branchItems)}

        {isSuperAdmin && renderGroup("Admin", adminItems)}
      </nav>

      {/* Bottom: Profile & Logout */}
      <div className="p-2 border-t border-hairline flex flex-col gap-1">
        <NavLink
          to="/profile"
          onClick={() => onClose?.()}
          title={collapsed ? user?.name || "Profile" : undefined}
          className={({ isActive }) =>
            `flex items-center gap-2.5 p-1.5 rounded-md ${
              collapsed ? "justify-center" : ""
            } ${
              isActive
                ? "bg-primary-soft text-primary"
                : "text-ink hover:bg-surface-hover"
            }`
          }
        >
          <div className="w-7 h-7 rounded-md bg-primary text-on-primary flex items-center justify-center text-caption font-semibold flex-shrink-0">
            {user?.name?.[0]?.toUpperCase() || "U"}
          </div>
          {!collapsed && (
            <div className="flex-1 min-w-0">
              <p className="text-body-sm font-medium text-ink truncate">
                {user?.name || "Profile"}
              </p>
              <p className="text-caption text-ink-muted truncate">
                {formattedRole}
              </p>
            </div>
          )}
        </NavLink>

        <button
          type="button"
          onClick={handleLogout}
          title={collapsed ? "Logout" : undefined}
          className={`flex items-center gap-2.5 h-8 rounded-md text-body-sm text-ink-muted hover:text-red-600 hover:bg-surface-hover ${
            collapsed ? "justify-center px-0" : "px-2.5"
          }`}
        >
          <LogOut size={15} className="flex-shrink-0" />
          {!collapsed && <span>Logout</span>}
        </button>
      </div>
    </aside>
  );
}
