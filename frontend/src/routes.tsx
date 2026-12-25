import type { ComponentType } from "react";
import { createBrowserRouter } from "react-router-dom";
import Layout from "@/components/layout/Layout";
import AuthLayout from "@/components/layout/AuthLayout";
import ProtectedRoute from "@/components/auth/ProtectedRoute";
import NotFoundPage from "@/pages/NotFoundPage";
import { PageLoading, PageLoadError } from "@/components/layout/RouteFallbacks";

// Each page is downloaded when it is first opened, not with the first visit.
const page = (load: () => Promise<{ default: ComponentType }>) => async () => ({
  Component: (await load()).default,
});

export const router = createBrowserRouter(
  [
    {
      HydrateFallback: PageLoading,
      errorElement: <PageLoadError />,
      children: [
        {
          path: "/",
          lazy: page(() => import("@/pages/LandingPage")),
        },
        {
          element: <AuthLayout />,
          children: [
            {
              path: "/login",
              lazy: page(() => import("@/pages/auth/LoginPage")),
            },
          ],
        },
        {
          element: <Layout />,
          children: [
            {
              element: <ProtectedRoute />,
              children: [
                {
                  path: "/dashboard",
                  lazy: page(() => import("@/pages/DashboardPage")),
                },
                {
                  path: "/profile",
                  lazy: page(() => import("@/pages/ProfilePage")),
                },
                {
                  path: "/notifications",
                  lazy: page(() => import("@/pages/NotificationsPage")),
                },
                {
                  path: "/change-password",
                  lazy: page(() => import("@/pages/auth/ChangePasswordPage")),
                },
                {
                  path: "/societies",
                  lazy: page(() => import("@/pages/societies/SocietyListPage")),
                },
                {
                  path: "/societies/:slug",
                  lazy: page(
                    () => import("@/pages/societies/SocietyDetailPage"),
                  ),
                },
                {
                  path: "/events",
                  lazy: page(() => import("@/pages/events/EventListPage")),
                },
                {
                  path: "/events/new",
                  lazy: page(() => import("@/pages/events/EventFormPage")),
                },
                {
                  path: "/events/:slug",
                  lazy: page(() => import("@/pages/events/EventDetailPage")),
                },
                {
                  path: "/events/:slug/edit",
                  lazy: page(() => import("@/pages/events/EventFormPage")),
                },
                {
                  path: "/projects",
                  lazy: page(() => import("@/pages/projects/ProjectListPage")),
                },
                {
                  path: "/projects/new",
                  lazy: page(() => import("@/pages/projects/ProjectFormPage")),
                },
                {
                  path: "/projects/:slug",
                  lazy: page(
                    () => import("@/pages/projects/ProjectDetailPage"),
                  ),
                },
                {
                  path: "/projects/:slug/edit",
                  lazy: page(() => import("@/pages/projects/ProjectFormPage")),
                },
                {
                  path: "/reports",
                  lazy: page(() => import("@/pages/reports/ReportListPage")),
                },
                {
                  path: "/reports/ai-audit",
                  lazy: page(() => import("@/pages/reports/AiAuditPage")),
                },
                {
                  path: "/reports/new",
                  lazy: page(() => import("@/pages/reports/ReportFormPage")),
                },
                {
                  path: "/reports/:slug",
                  lazy: page(() => import("@/pages/reports/ReportDetailPage")),
                },
                {
                  path: "/reports/:slug/edit",
                  lazy: page(() => import("@/pages/reports/ReportFormPage")),
                },
                {
                  path: "/announcements",
                  lazy: page(
                    () => import("@/pages/announcements/AnnouncementListPage"),
                  ),
                },
                {
                  path: "/announcements/new",
                  lazy: page(
                    () => import("@/pages/announcements/AnnouncementFormPage"),
                  ),
                },
                {
                  path: "/announcements/:slug",
                  lazy: page(
                    () =>
                      import("@/pages/announcements/AnnouncementDetailPage"),
                  ),
                },
                {
                  path: "/announcements/:slug/edit",
                  lazy: page(
                    () => import("@/pages/announcements/AnnouncementFormPage"),
                  ),
                },
                {
                  path: "/community",
                  lazy: page(() => import("@/pages/community/CommunityPage")),
                },
                {
                  path: "/channels/:slug",
                  lazy: page(
                    () => import("@/pages/channels/ChannelDetailPage"),
                  ),
                },
                {
                  path: "/boards",
                  lazy: page(() => import("@/pages/boards/BoardsPage")),
                },
                {
                  path: "/boards/:slug",
                  lazy: page(() => import("@/pages/boards/BoardDetailPage")),
                },
                {
                  path: "/tasks",
                  lazy: page(() => import("@/pages/tasks/TasksPage")),
                },
                {
                  path: "/notes",
                  lazy: page(() => import("@/pages/notes/NotesPage")),
                },
                {
                  path: "/finance",
                  lazy: page(() => import("@/pages/finance/FinancePage")),
                },
                {
                  path: "/roadmap",
                  lazy: page(() => import("@/pages/roadmap/RoadmapPage")),
                },
                {
                  path: "/calendar",
                  lazy: page(() => import("@/pages/calendar/CalendarPage")),
                },
                {
                  path: "/opportunities",
                  lazy: page(
                    () => import("@/pages/opportunities/OpportunitiesPage"),
                  ),
                },
                { path: "*", element: <NotFoundPage /> },
              ],
            },
            {
              element: (
                <ProtectedRoute
                  requiredModule="members"
                  requiredAction="view"
                />
              ),
              children: [
                {
                  path: "/officers",
                  lazy: page(() => import("@/pages/officers/OfficersPage")),
                },
              ],
            },
            {
              element: <ProtectedRoute requireSuperAdmin />,
              children: [
                {
                  path: "/societies/new",
                  lazy: page(() => import("@/pages/societies/SocietyFormPage")),
                },
                {
                  path: "/societies/:slug/edit",
                  lazy: page(() => import("@/pages/societies/SocietyFormPage")),
                },
                {
                  path: "/admin/users",
                  lazy: page(() => import("@/pages/admin/UserManagementPage")),
                },
                {
                  path: "/admin/users/:id",
                  lazy: page(() => import("@/pages/admin/UserDetailPage")),
                },
                {
                  path: "/admin/permissions",
                  lazy: page(() => import("@/pages/admin/RolePermissionsPage")),
                },
                {
                  path: "/admin/audit",
                  lazy: page(() => import("@/pages/admin/AuditLogPage")),
                },
              ],
            },
          ],
        },
      ],
    },
  ],
  {
    future: {
      v7_relativeSplatPath: true,
    },
  },
);
