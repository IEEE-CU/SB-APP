import { createElement, type ComponentType } from "react";
import { createBrowserRouter, Navigate, useLocation } from "react-router-dom";
import Layout from "@/components/layout/Layout";
import AuthLayout from "@/components/layout/AuthLayout";
import ProtectedRoute from "@/components/auth/ProtectedRoute";
import NotFoundPage from "@/pages/NotFoundPage";
import LandingPage from "@/pages/LandingPage";
import { PageLoading, PageLoadError } from "@/components/layout/RouteFallbacks";
import { pageTitle } from "@/lib/pageTitle";

// Each page is downloaded when it is first opened, not with the first visit. The landing
// page is the exception: it is the first visit, and waiting for it left the screen blank.
const page = (load: () => Promise<{ default: ComponentType }>) => async () => ({
  Component: (await load()).default,
});

// A form page serves both "new" and "edit". Keying it by the address starts a fresh
// form on every move, so one record's values are not carried into another.
const formPage =
  (load: () => Promise<{ default: ComponentType }>) => async () => {
    const Form = (await load()).default;
    return {
      Component: function FreshForm() {
        return createElement(Form, { key: useLocation().pathname });
      },
    };
  };

export const router = createBrowserRouter(
  [
    {
      HydrateFallback: PageLoading,
      errorElement: <PageLoadError />,
      children: [
        {
          path: "/",
          element: <LandingPage />,
        },
        {
          element: <AuthLayout />,
          children: [
            {
              path: "/login",
              handle: { title: "Sign in" },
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
                  handle: { title: "Dashboard" },
                  lazy: page(() => import("@/pages/DashboardPage")),
                },
                {
                  path: "/profile",
                  handle: { title: "Profile" },
                  lazy: page(() => import("@/pages/ProfilePage")),
                },
                {
                  path: "/notifications",
                  handle: { title: "Notifications" },
                  lazy: page(() => import("@/pages/NotificationsPage")),
                },
                {
                  path: "/change-password",
                  handle: { title: "Change password" },
                  lazy: page(() => import("@/pages/auth/ChangePasswordPage")),
                },
                {
                  path: "/societies",
                  handle: { title: "Societies" },
                  lazy: page(() => import("@/pages/societies/SocietyListPage")),
                },
                {
                  path: "/societies/:slug",
                  handle: { title: "Society" },
                  lazy: page(
                    () => import("@/pages/societies/SocietyDetailPage"),
                  ),
                },
                {
                  path: "/events",
                  handle: { title: "Events" },
                  lazy: page(() => import("@/pages/events/EventListPage")),
                },
                {
                  path: "/events/new",
                  handle: { title: "New event" },
                  lazy: formPage(() => import("@/pages/events/EventFormPage")),
                },
                {
                  path: "/events/:slug",
                  handle: { title: "Event" },
                  lazy: page(() => import("@/pages/events/EventDetailPage")),
                },
                {
                  path: "/events/:slug/edit",
                  handle: { title: "Edit event" },
                  lazy: formPage(() => import("@/pages/events/EventFormPage")),
                },
                {
                  path: "/projects",
                  handle: { title: "Projects" },
                  lazy: page(() => import("@/pages/projects/ProjectListPage")),
                },
                {
                  path: "/projects/new",
                  handle: { title: "New project" },
                  lazy: formPage(
                    () => import("@/pages/projects/ProjectFormPage"),
                  ),
                },
                {
                  path: "/projects/:slug",
                  handle: { title: "Project" },
                  lazy: page(
                    () => import("@/pages/projects/ProjectDetailPage"),
                  ),
                },
                {
                  path: "/projects/:slug/edit",
                  handle: { title: "Edit project" },
                  lazy: formPage(
                    () => import("@/pages/projects/ProjectFormPage"),
                  ),
                },
                {
                  path: "/reports",
                  handle: { title: "Reports" },
                  lazy: page(() => import("@/pages/reports/ReportListPage")),
                },
                {
                  path: "/reports/ai-audit",
                  handle: { title: "AI audit" },
                  lazy: page(() => import("@/pages/reports/AiAuditPage")),
                },
                {
                  path: "/reports/new",
                  handle: { title: "New report" },
                  lazy: formPage(
                    () => import("@/pages/reports/ReportFormPage"),
                  ),
                },
                {
                  path: "/reports/:slug",
                  handle: { title: "Report" },
                  lazy: page(() => import("@/pages/reports/ReportDetailPage")),
                },
                {
                  path: "/reports/:slug/edit",
                  handle: { title: "Edit report" },
                  lazy: formPage(
                    () => import("@/pages/reports/ReportFormPage"),
                  ),
                },
                {
                  path: "/announcements",
                  handle: { title: "Announcements" },
                  lazy: page(
                    () => import("@/pages/announcements/AnnouncementListPage"),
                  ),
                },
                {
                  path: "/announcements/new",
                  handle: { title: "New announcement" },
                  lazy: formPage(
                    () => import("@/pages/announcements/AnnouncementFormPage"),
                  ),
                },
                {
                  path: "/announcements/:slug",
                  handle: { title: "Announcement" },
                  lazy: page(
                    () =>
                      import("@/pages/announcements/AnnouncementDetailPage"),
                  ),
                },
                {
                  path: "/announcements/:slug/edit",
                  handle: { title: "Edit announcement" },
                  lazy: formPage(
                    () => import("@/pages/announcements/AnnouncementFormPage"),
                  ),
                },
                {
                  path: "/community",
                  handle: { title: "Community" },
                  lazy: page(() => import("@/pages/community/CommunityPage")),
                },
                {
                  path: "/channels/:slug",
                  handle: { title: "Channel" },
                  lazy: page(
                    () => import("@/pages/channels/ChannelDetailPage"),
                  ),
                },
                // boards became tasks; old links and bookmarks still arrive
                {
                  path: "/boards",
                  element: <Navigate to="/tasks?view=board" replace />,
                },
                {
                  path: "/boards/:slug",
                  element: <Navigate to="/tasks?view=board" replace />,
                },
                {
                  path: "/tasks",
                  handle: { title: "Tasks" },
                  lazy: page(() => import("@/pages/tasks/TasksPage")),
                },
                {
                  path: "/my-work",
                  handle: { title: "My Work" },
                  lazy: page(() => import("@/pages/tasks/MyWorkPage")),
                },
                {
                  path: "/notes",
                  handle: { title: "Notes" },
                  lazy: page(() => import("@/pages/notes/NotesPage")),
                },
                {
                  path: "/finance",
                  handle: { title: "Finance" },
                  lazy: page(() => import("@/pages/finance/FinancePage")),
                },
                {
                  path: "/roadmap",
                  handle: { title: "Roadmap" },
                  lazy: page(() => import("@/pages/roadmap/RoadmapPage")),
                },
                {
                  path: "/calendar",
                  handle: { title: "Calendar" },
                  lazy: page(() => import("@/pages/calendar/CalendarPage")),
                },
                {
                  path: "/opportunities",
                  handle: { title: "Opportunities" },
                  lazy: page(
                    () => import("@/pages/opportunities/OpportunitiesPage"),
                  ),
                },
                {
                  path: "*",
                  handle: { title: "Page not found" },
                  element: <NotFoundPage />,
                },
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
                  handle: { title: "Officers" },
                  lazy: page(() => import("@/pages/officers/OfficersPage")),
                },
              ],
            },
            {
              element: <ProtectedRoute requireSuperAdmin />,
              children: [
                {
                  path: "/societies/new",
                  handle: { title: "New society" },
                  lazy: formPage(
                    () => import("@/pages/societies/SocietyFormPage"),
                  ),
                },
                {
                  path: "/societies/:slug/edit",
                  handle: { title: "Edit society" },
                  lazy: formPage(
                    () => import("@/pages/societies/SocietyFormPage"),
                  ),
                },
                {
                  path: "/admin/users",
                  handle: { title: "Users" },
                  lazy: page(() => import("@/pages/admin/UserManagementPage")),
                },
                {
                  path: "/admin/users/:id",
                  handle: { title: "User" },
                  lazy: page(() => import("@/pages/admin/UserDetailPage")),
                },
                {
                  path: "/admin/permissions",
                  handle: { title: "Role permissions" },
                  lazy: page(() => import("@/pages/admin/RolePermissionsPage")),
                },
                {
                  path: "/admin/audit",
                  handle: { title: "Audit log" },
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

const setTitle = ({ matches }: typeof router.state) => {
  document.title = pageTitle(matches);
};
setTitle(router.state);
router.subscribe(setTitle);
