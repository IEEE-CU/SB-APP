# SB-APP task board

Status: todo / doing / review / done

## Phase 1: make what exists work
| ID | Task | Who | Status | Owns |
|---|---|---|---|---|
| P1-A | Event and project forms send what the models require, show server errors, edit mode works | Gemini | done | frontend/src/pages/events/EventFormPage.tsx, frontend/src/pages/projects/ProjectFormPage.tsx, frontend/src/services/{events,projects}.ts, frontend/src/types/* |
| P1-B | DM send, un-tick task, report self-approval and dropped report fields | Gemini | done | frontend/src/services/conversations.ts, backend/src/routes/tasks.js, backend/src/routes/projectReports.js, backend/src/models/ProjectReport.js, matching backend tests |
| P1-C | Single permission system: society + role memberships, society guard on every route, lock the permission matrix to super admin | Claude | done (society guard per route still to widen to reads) | backend middleware, routes/societies.js, routes/dashboard.js, controllers/rbac |
| P1-D | Frontend checks `module:action`; admin and board menus visible to the right roles | Gemini | doing | hooks, lib/permissions*, Sidebar, routes.tsx |
| P1-E | User invite and role assignment screens | Gemini | doing | pages/admin |
| P1-H | Super admin adds, edits and retires societies, chapters and affinity groups from the admin panel (type field, soft retire, no hardcoded lists in UI or code) | Gemini | doing | Society model, routes/societies.js, pages/admin, pages/societies, SocietySwitcher |
| P1-F | Private channels, thread replies, calendar date shift | Gemini | todo | routes/channels.js, Channel model, channel UI, CalendarPage |
| P1-G | Remove invented data and dead buttons; `npm run dev` without `.env` | Haiku/Gemini | todo | listed per run |

## Phase 2: Drive and documents (blocked on: Google account type, sample documents, Gemini API key)
Year / Society / Event folders, auto-upload of reports and photos, attendance sheet, template-driven generator, NFA approval, certificates, email.

Decisions (from the owner): Google Workspace with Shared Drives. One approval step only, by the faculty advisor of that society. Reference documents will be supplied; generated documents (reports, NFAs, certificates) are editable in the app and can be uploaded/downloaded in several formats (DOCX and PDF first). Societies, chapters and affinity groups are managed by the super admin at any time.

Also in phase 2 (owner request): task assignment to people or teams with due dates, a "my work" view, and email on assignment and before deadlines.

## Phase 4 (after the 3 days)
Space/Folder/List hierarchy, custom fields, Gantt, automations, Discord-style servers.

## Phase 3: vTools and launch (blocked on: vTools skill)
Draft via Claude in Chrome on the operator's computer, approval before publish, Render + Atlas.

## Acceptance for every task
Unit tests, lint, typecheck and build pass; the fixed behaviour is demonstrated against the running app.

## Do not
Push, deploy, commit, or change anything outside the "Owns" column.

## UI rebuild (owner request: UI is cluttered)
Brief: docs/ui-brief.md. Stage 1 doing (Gemini); stages 2 and 3 todo. After the rebuild: remaining Phase 1 items, job assigning with mail, then push and open the PR. AI document generation comes after that.

## Roles and isolation (owner request)
Done: society-position keys (cs-webmaster); Chair Elect replaces Vice Chair; Joint Secretary and Junior Webmaster; Local Advisory Committee as super admin; cross-society reads blocked (utils/societyScope.js).
Todo: per-position permission review with the owner; switcher shows only own society; job assignments with in-app notifications (not email); ClickUp-style lists; security pass (seed passwords, rate limits, dependency audit, tokens in localStorage); storage; Google Calendar.

## Role system (approved plan, phase A)
Done: appointments with terms and approval, per-unit access (x-unit-id), position matrix, unit switcher, Officers page.
Todo: permission review of every page per position; role-matrix editor for super admin.
Phase B: done non-breaking dependency updates (uncommitted: hook blocks until Mongoose 9); forced password change; production bootstrap script.

## Task list added 2026-12-17 (in order)
- [ ] Finish removing the old role system (in progress).
- [ ] Real account emails: super admin can change any account's email; bulk import from a sheet (name, email, unit, position); no invented addresses. NEEDS from user: the real list.
- [ ] Rework every create/edit page and create dialog: event, project, report, announcement, society, channel, board, task, invite user, report officer. Fix their features, not only looks.
- [ ] Force a password change on first login; email invites and password reset. NEEDS from user: a sending mailbox/SMTP credentials.
- [ ] Hosted database with daily backups and tested restore; setup script that never deletes data. NEEDS from user: database account.
- [ ] Run tests automatically on every pull request.
- [ ] Officer handover at term end: open tasks move to the successor.
- [ ] QR attendance that feeds certificates.
- [ ] Automatic Drive folders per year, society and event. NEEDS from user: Workspace Shared Drive and service account.

## Current order (user, 2026-12-17): frontend and features first, security after
Spec: docs/tasks-spec.md. 1 create screens, 2 task model and lists, 3 notifications and My Work,
4 list/board/calendar, 5 templates and recurring, 6 automations. Then security, then go-live.
