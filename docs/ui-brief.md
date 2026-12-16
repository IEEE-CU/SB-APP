# UI rebuild brief

Goal: a calm, dense work tool in the spirit of ClickUp. Rebuild layout and components; keep React, Tailwind, services, stores, routes and permission gates.

## Rules
- One accent: IEEE blue `#00629B`. Everything else neutral greys. No gradients, glows, hero banners or glass effects. Light and dark both work.
- Type: page title 20px semibold, section title 14px semibold, body 13-14px. No all-caps tracked labels.
- Spacing on a 4px grid. Radius 8px. Borders 1px; shadows only on popovers and modals.
- Page width is fluid; content starts directly under a one-line page header: title, short count, actions on the right.
- Lists are tables or compact rows, not large cards. Every list has loading, empty (with one action) and error states.
- No animation on page load. No invented numbers or placeholder people.
- Usable at 390px wide: sidebar becomes a drawer, tables scroll inside their container.

## Shell
- Sidebar (240px, collapsible): workspace (society) switcher at the top, then
  - **Home:** Dashboard, My Tasks, Calendar
  - **Workspace:** Events, Projects, Boards, Reports, Chat
  - **Branch:** Announcements, Societies, Opportunities
  - **Admin** (super admin only): Users & roles
  - Profile and logout at the bottom.
- Top bar (48px): breadcrumb on the left, theme toggle on the right. No duplicate society switcher or user name.

## Dashboard
A row of four small stat tiles, then two columns: "My tasks" and "Upcoming events" (rows), then recent projects. Societies are not listed here.

## Shared components (`frontend/src/components/ui`)
PageHeader, Button, Input/Select, DataTable, EmptyState, Modal, Badge, StatTile. Pages use these instead of one-off styles.

## Stages
1. Tokens, shared components, shell, Dashboard.
2. Events, Projects, Reports, Announcements, Societies (list, detail, form).
3. Tasks, Boards, Calendar, Chat/Community, Admin, Profile, Auth.
