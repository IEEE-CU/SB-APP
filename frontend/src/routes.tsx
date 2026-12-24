import { createBrowserRouter } from "react-router-dom";
import Layout from "@/components/layout/Layout";
import AuthLayout from "@/components/layout/AuthLayout";
import ProtectedRoute from "@/components/auth/ProtectedRoute";
import LoginPage from "@/pages/auth/LoginPage";
import ChangePasswordPage from "@/pages/auth/ChangePasswordPage";
import DashboardPage from "@/pages/DashboardPage";
import ProfilePage from "@/pages/ProfilePage";
import NotificationsPage from "@/pages/NotificationsPage";
import SocietyListPage from "@/pages/societies/SocietyListPage";
import SocietyDetailPage from "@/pages/societies/SocietyDetailPage";
import SocietyFormPage from "@/pages/societies/SocietyFormPage";
import EventListPage from "@/pages/events/EventListPage";
import EventDetailPage from "@/pages/events/EventDetailPage";
import EventFormPage from "@/pages/events/EventFormPage";
import ProjectListPage from "@/pages/projects/ProjectListPage";
import ProjectDetailPage from "@/pages/projects/ProjectDetailPage";
import ProjectFormPage from "@/pages/projects/ProjectFormPage";
import ReportListPage from "@/pages/reports/ReportListPage";
import ReportDetailPage from "@/pages/reports/ReportDetailPage";
import ReportFormPage from "@/pages/reports/ReportFormPage";
import AiAuditPage from "@/pages/reports/AiAuditPage";
import AnnouncementListPage from "@/pages/announcements/AnnouncementListPage";
import AnnouncementDetailPage from "@/pages/announcements/AnnouncementDetailPage";
import AnnouncementFormPage from "@/pages/announcements/AnnouncementFormPage";
import CommunityPage from "@/pages/community/CommunityPage";
import CalendarPage from "@/pages/calendar/CalendarPage";
import OpportunitiesPage from "@/pages/opportunities/OpportunitiesPage";
import ChannelDetailPage from "@/pages/channels/ChannelDetailPage";
import BoardsPage from "@/pages/boards/BoardsPage";
import BoardDetailPage from "@/pages/boards/BoardDetailPage";
import RoadmapPage from "@/pages/roadmap/RoadmapPage";
import FinancePage from "@/pages/finance/FinancePage";
import NotesPage from "@/pages/notes/NotesPage";
import TasksPage from "@/pages/tasks/TasksPage";
import UserManagementPage from "@/pages/admin/UserManagementPage";
import UserDetailPage from "@/pages/admin/UserDetailPage";
import RolePermissionsPage from "@/pages/admin/RolePermissionsPage";
import AuditLogPage from "@/pages/admin/AuditLogPage";
import OfficersPage from "@/pages/officers/OfficersPage";
import LandingPage from "@/pages/LandingPage";
import NotFoundPage from "@/pages/NotFoundPage";

export const router = createBrowserRouter(
  [
    {
      path: "/",
      element: <LandingPage />,
    },
    {
      element: <AuthLayout />,
      children: [{ path: "/login", element: <LoginPage /> }],
    },
    {
      element: <Layout />,
      children: [
        {
          element: <ProtectedRoute />,
          children: [
            { path: "/dashboard", element: <DashboardPage /> },
            { path: "/profile", element: <ProfilePage /> },
            { path: "/notifications", element: <NotificationsPage /> },
            { path: "/change-password", element: <ChangePasswordPage /> },
            { path: "/societies", element: <SocietyListPage /> },
            { path: "/societies/:slug", element: <SocietyDetailPage /> },
            { path: "/events", element: <EventListPage /> },
            { path: "/events/new", element: <EventFormPage /> },
            { path: "/events/:slug", element: <EventDetailPage /> },
            { path: "/events/:slug/edit", element: <EventFormPage /> },
            { path: "/projects", element: <ProjectListPage /> },
            { path: "/projects/new", element: <ProjectFormPage /> },
            { path: "/projects/:slug", element: <ProjectDetailPage /> },
            { path: "/projects/:slug/edit", element: <ProjectFormPage /> },
            { path: "/reports", element: <ReportListPage /> },
            { path: "/reports/ai-audit", element: <AiAuditPage /> },
            { path: "/reports/new", element: <ReportFormPage /> },
            { path: "/reports/:slug", element: <ReportDetailPage /> },
            { path: "/reports/:slug/edit", element: <ReportFormPage /> },
            { path: "/announcements", element: <AnnouncementListPage /> },
            { path: "/announcements/new", element: <AnnouncementFormPage /> },
            {
              path: "/announcements/:slug",
              element: <AnnouncementDetailPage />,
            },
            {
              path: "/announcements/:slug/edit",
              element: <AnnouncementFormPage />,
            },
            { path: "/community", element: <CommunityPage /> },
            { path: "/channels/:slug", element: <ChannelDetailPage /> },
            { path: "/boards", element: <BoardsPage /> },
            { path: "/boards/:slug", element: <BoardDetailPage /> },
            { path: "/tasks", element: <TasksPage /> },
            { path: "/notes", element: <NotesPage /> },
            { path: "/finance", element: <FinancePage /> },
            { path: "/roadmap", element: <RoadmapPage /> },
            { path: "/calendar", element: <CalendarPage /> },
            { path: "/opportunities", element: <OpportunitiesPage /> },
            { path: "*", element: <NotFoundPage /> },
          ],
        },
        {
          element: (
            <ProtectedRoute requiredModule="members" requiredAction="view" />
          ),
          children: [{ path: "/officers", element: <OfficersPage /> }],
        },
        {
          element: <ProtectedRoute requireSuperAdmin />,
          children: [
            { path: "/societies/new", element: <SocietyFormPage /> },
            { path: "/societies/:slug/edit", element: <SocietyFormPage /> },
            { path: "/admin/users", element: <UserManagementPage /> },
            { path: "/admin/users/:id", element: <UserDetailPage /> },
            { path: "/admin/permissions", element: <RolePermissionsPage /> },
            { path: "/admin/audit", element: <AuditLogPage /> },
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
