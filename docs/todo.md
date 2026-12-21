# TODO tracker

Placeholders that exist in the code on purpose, plus follow-ups from the audits. Update this file when an item is built or dropped.

## Placeholder stubs (kept, not mounted)

| Item                  | Where                                                                                                                | State                                                                                                                                      |
| --------------------- | -------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| Email delivery        | `backend/src/routes/email.js`, `controllers/emailController.js`, `services/email/EmailService.js`, `config/email.js` | `send()` throws TODO. Route not mounted in `server.js`.                                                                                    |
| PDF generation        | `backend/src/routes/pdf.js`, `controllers/pdfController.js`, `services/pdf/PdfService.js`                            | Generate and preview throw TODO. Route not mounted.                                                                                        |
| Backup service        | `backend/src/services/backup/BackupService.js`                                                                       | Throws TODO. Real backup today is `backend/src/scripts/backup.js` (`npm run backup`). Decide: wire the script in here, or delete the stub. |
| Storage HTTP handlers | `backend/src/services/storage/StorageService.js` (`upload`, `remove`, `list` handlers)                               | Throw TODO. The `/storage` router stays unmounted until it has auth (AUD-001, guarded by `test/unit/storage-unmounted.test.js`).           |

## Follow-ups

| Item                                    | Notes                                                                                                                                                                                                                                                                                                                                                                  |
| --------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Production admin bootstrap              | Seeded admins have short passwords. Create the first admin from env vars in prod.                                                                                                                                                                                                                                                                                      |
| Production compose, reverse proxy, TLS  | `docker-compose.prod.yml` is a draft.                                                                                                                                                                                                                                                                                                                                  |
| Weekly cloud backups                    | Needs the target server details.                                                                                                                                                                                                                                                                                                                                       |
| Branch protection on `main`             | Not set, so CI blocks nothing. Needs repo admin.                                                                                                                                                                                                                                                                                                                       |
| Authenticated streaming upload endpoint | Current multer memory upload caps at 10 MB. Needed for big files.                                                                                                                                                                                                                                                                                                      |
| Split the biggest route files           | After the Postgres migration merges. One file at a time, integration tests as the safety net: `societies.js` (1,076 lines), `channels.js` (755), `transactions.js` (620), `events.js` (548). Target: route (HTTP only), service (rules), queries (Prisma). About 1-2 days each. Also split `presenceService.js` (705).                                                 |
| Decide the fate of `start.js`           | Root `npm run dev` launcher (29 lines) that starts backend `dev:temp` (temporary Postgres database plus seed) and the frontend. Revisit after the migration (phase 7 or 9): keep and repoint at the Postgres dev flow, replace with `concurrently` (needs a new package), or delete (two unit tests scan `start.js` and need a small edit).                                        |
| Add `.gitattributes`                    | No line-ending rules, so CRLF and LF files mix and every commit warns. Add `* text=auto` rules, normalize once, in its own PR (about 20 minutes).                                                                                                                                                                                                                      |
| Add `.coderabbit.yaml`                  | None exists. Set `base_branches` for stacked PRs, path filters, and a lock-file ignore to cut review noise (about 15 minutes).                                                                                                                                                                                                                                         |
| Install `trufflehog` locally            | The pre-commit secret scan is skipped when the binary is missing, so secrets are only checked in CI. Needs a download and approval (about 10 minutes).                                                                                                                                                                                                                 |
| Ignore test output in `.gitignore`      | `lcov-*.info` and `pw-out/` are ignored only through one machine's `.git/info/exclude`. Add them to the shared `.gitignore` so teammates cannot commit them (about 5 minutes).                                                                                                                                                                                         |
| Lighten the pre-push hook               | It runs the whole unit suite, which is slow and blocks pushes on any failure. Run only affected tests locally and leave the full suite to CI (about 30 minutes).                                                                                                                                                                                                       |
| Repo hygiene files                      | Missing: `.github/CODEOWNERS`, a PR template, `CONTRIBUTING.md`, `SECURITY.md`, `.editorconfig`. CODEOWNERS plus branch protection makes reviews enforceable (about 1 hour for all).                                                                                                                                                                                   |
| Frontend has no unit tests              | No `*.test.*` files under `frontend/src`. Start with the TanStack Query hooks and the auth and permission helpers (about 1 day for a first set).                                                                                                                                                                                                                       |
| Replace `console.log` in the backend    | 11 files under `backend/src` still call `console.log`. Move them to the shared logger so output is structured and can be silenced (about 2 hours).                                                                                                                                                                                                                     |
| Node version mismatch in Docker         | `backend/Dockerfile` uses `node:22-alpine` while every `package.json` requires `^24.0.0`. Align the image and CI to one version (about 10 minutes).                                                                                                                                                                                                                    |
| Auth token in `localStorage`            | The frontend keeps the JWT in `localStorage`, so any XSS can steal it. Move to an httpOnly, SameSite cookie with CSRF protection, or accept and document the risk. Also decide on token revocation: tokens last 8 hours and no revoke path was found in the auth flow (about 1-2 days).                                                                                |
| CORS fallback in production             | `server.js` falls back to the localhost origins when `FRONTEND_URL` is unset. In production, fail at start-up instead (about 15 minutes).                                                                                                                                                                                                                              |
| Global 10 MB body limit                 | `express.json` and `urlencoded` allow 10 MB on every route. Lower the default and raise it only on routes that need it (about 30 minutes).                                                                                                                                                                                                                             |
| Deeper CI security scans                | CI runs `npm audit` only. Consider CodeQL, dependency review, and a container scan (Trivy) on the images (about 1 hour).                                                                                                                                                                                                                                               |
| Pin Docker images                       | Compose and Dockerfiles use floating tags (`redis:7-alpine`, `node:22-alpine`). Pin to digests and let Dependabot bump them (about 30 minutes).                                                                                                                                                                                                                        |
| Frontend code splitting                 | No `lazy()` imports and no `manualChunks`, so the whole app and `framer-motion` load on the first visit. Lazy-load routes and split vendor chunks (about 2 hours).                                                                                                                                                                                                     |
| Split the huge frontend pages           | `CommunityPage.tsx` (1,310 lines), `LandingPage.tsx` (1,041), `CalendarPage.tsx` (746), `OfficersPage.tsx` (672). Split into smaller components and hooks, after the migration (about 1-2 days each).                                                                                                                                                                  |
| Accessibility pass                      | 14 `<input>` elements but 8 `<label>` elements, so some inputs may lack an accessible name. No `prefers-reduced-motion` handling although `framer-motion` animates widely. Audit and fix (about 2 hours).                                                                                                                                                              |
| Page titles and meta description        | `document.title` is never set and `index.html` has no description, so every tab reads the same. Set a title per route (about 1 hour).                                                                                                                                                                                                                                  |
| Landing page: blank first paint         | The first screenshot after loading `/` is fully white; it renders about 3 seconds later. Likely a pre-hydration or entrance-animation flash. Show the hero immediately (about 1 hour).                                                                                                                                                                                 |
| Landing page: translucent sticky header | Scrolling lets section text and blue buttons show through the nav bar behind the links. Give the header an opaque or blurred background (about 30 minutes).                                                                                                                                                                                                            |
| Much richer seed data                   | The seed leaves Events, Boards, Reports, Chat channels and Tasks empty, so most screens cannot be tested or demoed. Extend `src/scripts/seed.js` to cover every module with realistic volume: events in all statuses, boards with cards, reports of each type, channels with messages, tasks, appointments, notifications, multiple societies and roles (about 1 day). |
| Build the notification system           | Pieces exist but nothing is connected (see the Notifications section below): no producers, no bell, no live updates, no tests. Plan: producers, query hooks, socket listener, bell and drawer, tests (about 1.5 days).                                                                                                                                                 |
| Remove `any` types in the frontend      | 46 uses of `any` weaken `npm run typecheck`. Replace with real types, starting with API payloads (about 3 hours).                                                                                                                                                                                                                                                      |
| User detail always shows "Inactive" | `UserDetailPage.tsx:60` reads `user.isActive`, but the User model never had that field (Mongo or Postgres), so every user looks inactive. Remove the badge or add a real status (about 20 minutes). Found in the manual test. |
| Channel list "All units" view | For branch-wide roles the channel list with no unit selected shows only the first society's channels (old behaviour, kept). Channels in other units appear after picking that unit. Decide whether to list all (about 30 minutes). |
| Dev socket hardcoded to port 5000 | `frontend/src/lib/socket.ts` connects Socket.IO straight to `localhost:5000` in dev, ignoring the Vite proxy, so a backend on another port gets no live updates (about 15 minutes). |
| Forbidden project shows generic error | Opening another unit's project as a scoped office-bearer shows "Something went wrong" instead of a not-allowed message. Access is correctly blocked (about 20 minutes). |
| Real Postgres plus Garage run           | Manually exercised on Postgres: S3 service layer on Garage (upload/list/download/delete OK), finance API (create, self-approve denied, approve, double-approve and edit-after-approval rejected, reversal, balance, scoping), change-password (old 401, new 200). Not covered: S3 over HTTP (storage router is unmounted, AUD-001) and finance UI (none exists). Admin can approve their own reversal; chairs cannot self-approve. |

## MongoDB to PostgreSQL migration (branch `migration/postgres`)

Migration finished and merged (phases 1-9). The original plan doc was removed; it is in git history. Decided: go, Prisma, UUID ids, real DB transactions for every multi-write operation. This section holds the gates that must be true before merging to `main`.

### Progress snapshot (update this as you go)


All routes, scripts, CI, backup/restore and the Mongo dependency removal are done on `main` (phases 1 to 8). Phase 9 checks run on 2026-12-21 against `main` c62f4bc: integration suite 49/49 files, unit 459 pass (1 skipped), browser specs 15/15, lint 0 errors, typecheck clean, `mongoose`/`mongodb`/`MONGO` grep finds only historical comments, and a fresh clone (`npm ci`, Postgres on a spare port, migrate + seed, API boot) answers `/api/v1/health` with the database connected. Still open: Sonar scan (needs a token), a manual run through every page, hosting and backup scheduling decisions, and archiving the migration plan. The prod compose now runs `prisma migrate deploy` through a one-shot `migrate` service before the backend starts (verified on an empty database: 41 tables, backend healthy).

Local run `docker compose up -d postgres`, then `node scripts/run-integration-tests.js <file>` from `backend/` (the harness creates and drops its own database).

### Gate 1: RBAC must be proven, not assumed

RBAC (roles, permissions, appointments, society scope) is the most security-critical read path and the hardest to port. It is not done until every item below has a test that fails when the behaviour is broken:

1. Every seeded role is checked against the expected permission matrix (`backend/scripts/verify-rbac-matrix.js` is the starting point), on Postgres, with the result compared to the Mongo baseline recorded before the port.
2. Society scope: a user with a role in society A is denied society B's data, for every module, with that route's existing status (for example `GET /events/:id` keeps its 404 so the event's existence stays hidden) (finance, events, projects, tasks, announcements, channels, notes, reports).
3. Appointments: only approved appointments grant access; pending and ended appointments do not, including the moment an appointment ends.
4. Role changes take effect on the next request (session revocation and permission cache), and a deleted role or user leaves no access behind.
5. No route is reachable without a permission check: an automated test lists every mounted route and fails on any that has neither a guard nor an explicit public marker.
6. Negative tests exist next to every positive one (the wrong role is refused, not just the right role allowed).

### Gate 2: atomicity must be proven

Each operation below runs in one database transaction, and has a test that forces a failure halfway and checks nothing was written: transaction approval plus its audit row, role assignment plus its audit row, event registration plus its audit row (the app has no seat limit today, so the race that matters is the same person registering twice: eight parallel requests, exactly one wins; `event-registration-index.integration.test.js`; a real capacity limit would be a new feature and is not part of this migration), society creation with its default channels and roles, and any other route that writes more than one row.

### Gate 3: the rest

Backend unit, contract and integration suites green on Postgres in CI; every frontend browser spec green; a fresh clone starts with `docker compose up`; no `mongoose`, `mongodb` or `MONGO` reference remains (done in phase 8); `backup` then `restore` round-trips a seeded database.

## Scaling and caching: what is done and what is not

Done: with `REDIS_URL` set, rate-limit counters, the Socket.IO adapter, permission-cache invalidation and the nightly scrape lock are shared between instances. Without it the app runs as before on one process.

Done: the frontend reads through TanStack Query (`frontend/src/queries`, `lib/queryClient.ts`). Cache keys include the login token and society, writes go through `useWrite` and invalidate related reads, and `lib/apiCache.ts` is gone. Edit-form prefill, societies and permissions also read through the cache. Detail pages open from the cached list row and rows warm the record on hover. Lists keep the previous rows (dimmed) while the next page loads, never across a society or login change. Refresh failures, offline, forbidden and ended-session messages come from one place (`lib/queryErrors.ts`); any 401 except a password check ends the session. Channels and chat messages are cached and socket events patch the cache (`queries/messageCache.ts`). Still outside the cache: community page messages, presence, and notifications (nothing creates them and no frontend code listens; see the Notifications section).

| Item                                       | Notes                                                                                                                                                                                                                                                                                                                                     |
| ------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Presence, typing and notification delivery | `services/presenceService.js` keeps `userSockets` and `socketUserMap` in process memory and scans local rooms. Until this moves to Redis or adapter-aware calls (`fetchSockets`, rooms per user), `ENABLE_CLUSTER` and running more than one backend instance stay unsupported.                                                           |
| Redis failure behaviour                    | The Redis client rejects commands at once when disconnected and gives up on a silent command after 5 s. With Redis down, the general rate limit lets requests through; login, registration and AI requests return an error (fail closed). Confirm that is the wanted trade-off, and test it against a stopped Redis before relying on it. |

## Notifications: built in pieces, connected to nothing

Checked on 2026-12-20. Three separate pieces exist and none of them touches another:

| Piece          | Where                                                                               | State                                                                                                                                      |
| -------------- | ----------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| REST API       | `backend/src/routes/notifications.js`, model `models/Notification.js`               | `GET /notifications` (latest 50 plus `unreadCount`), `PATCH /:id/read`, `PATCH /read-all`. Works, scoped to the caller. No test covers it. |
| Socket emitter | `sendNotificationToUser(io, userId, notification)` in `services/presenceService.js` | Emits `notification:new` to the user's sockets. **Nothing in the backend calls it**, and it does not save anything.                        |
| Drawer UI      | `frontend/src/components/layout/NotificationDrawer.tsx`                             | Presentational only (takes props). Not imported anywhere. No bell button, no fetch, no socket listener, no query hook.                     |

Consequence: no `Notification` row is ever created by the app, so the API always returns an empty list, and a user is never told about anything (approved appointment, new announcement, reply, event change).

What a working version needs, in order:

1. **Producers (backend).** Decide the events (suggest: appointment approved or ended, announcement published, event changed, thread reply, mention). One helper `notify(userIds, {title, message, type, link})` that saves a `Notification` row, then calls `sendNotificationToUser`. Call it from the controllers that own those events. Never notify the actor about their own action.
2. **Read side (frontend).** `queries/notifications.ts`: `useNotifications()` with key `["notifications", scope]` (add `notifications` to `RELATED` and to the contract test), a mark-read and mark-all-read mutation through `useWrite`.
3. **Live updates.** One socket listener (mount it next to the presence code in `Layout`) for `notification:new` that patches the cached list and the unread count, the same way `queries/messageCache.ts` does for chat. On reconnect, re-read the list (reuse `refreshOnReconnect` in `lib/socketRejoin.ts`), because anything sent while offline is missed.
4. **UI.** Bell with unread badge in the header, mount `NotificationDrawer`, click opens the linked page and marks it read. Give it empty and error states.
5. **Tests.** Backend integration: a user only sees their own, marking read is owner-only, producers fire once. Browser spec: trigger an event as user A, user B sees the badge without reload, mark read, offline gap is recovered after reconnect.
6. **Scaling note.** `sendNotificationToUser` uses the in-process `userSockets` map, so it inherits the single-instance limit in the presence row below; the saved row still reaches the user on their next fetch.

Effort: about 1.5 days for producers on three event types plus the UI, plus half a day for tests. The producers are the part that needs a product decision first.

## Built but not wired in (kept on purpose)

These components exist in `frontend/src/` but no route or component imports them yet. They were kept so nobody rebuilds them from scratch.

### Frontend ready, backend ready: only the UI wiring is missing

| File                                        | Backend that already exists                                                    | To do                                                                                          |
| ------------------------------------------- | ------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------- |
| `components/channels/PollCard.tsx`          | `POST /api/v1/channels/messages/:messageId/poll/vote`, poll field on `Message` | Render in `ChannelChatFeed`, add a poll-create form, call the vote endpoint.                   |
| `components/layout/NotificationDrawer.tsx`  | `GET /api/v1/notifications`, `PATCH /:id/read`, `PATCH /read-all`              | Nothing creates notifications yet; see the Notifications section above before wiring the bell. |
| `components/ui/ImportModal.tsx`             | `POST /api/v1/societies/:societyId/importer/slack` and `/todoist`              | Add an admin screen that opens it and posts the parsed file.                                   |
| `components/canvas/CollaborativeCanvas.tsx` | `canvas:draw` relay in `presenceService.js` (room `channel:<id>`)              | Mount on a channel page. Strokes are relayed only, not saved.                                  |

### Frontend ready, backend NOT built: needs backend work first

| File                                            | Missing backend                                                                                       | To do                                                                             |
| ----------------------------------------------- | ----------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| `components/canvas/CollaborativeCanvasView.tsx` | Socket handlers `canvas:join`, `canvas:update`, `canvas:sync` and a canvas model to save elements     | Build the handlers and model, then mount it.                                      |
| `components/canvas/NoteEditor.tsx`              | None: `Note` model and `/api/v1/societies/:societyId/notes` routes already exist                      | Wire `onSave(title, html)` to those routes, then mount it.                        |
| `components/board/VisualRoadmap.tsx`            | None: `Sprint` and `Milestone` models and `/api/v1/societies/:societyId/roadmap` routes already exist | Fetch from those routes and pass `sprints` and `milestones` props, then mount it. |
| `services/googleDriveService.ts`                | None needed: it runs in the browser with `gapi`. Needs a Google client ID in env.                     | Decide if Drive export is wanted, then add the client ID and a button.            |

### Presence UI (kept)

| File                                                            | Note                                                                                                                                                                              |
| --------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `components/ui/UserPresenceBadge.tsx`, `store/presenceStore.ts` | The backend already emits `presence:update` (`presenceService.js`), but no frontend code listens. To do: subscribe the store to that event and show the badge next to user names. |

### Removed and not restored

Restore any of these with `git restore --source=8b9b5a7 -- <repo-relative path>` (for example `frontend/mock` or `backend/src/tests`).

- `frontend/mock/` (json-server mock): the real backend replaced it, and keeping it needed an extra dev dependency.
- `backend/src/tests/` (5 manual storage scripts): replaced by the integration tests and the Garage S3 run.
- `components/ui/TypingIndicator.tsx`: duplicate of the live `components/messaging/TypingIndicator.tsx`, which is wired to `typing:update`.
- `lib/permissions.ts`: duplicate of the live `lib/permissionLevels.ts` and `usePermissions`.
- `services/community.ts`: `CommunityPage` uses `channelsService`. The `/api/community/messages` backend route is still there.
- `backend/src/services/storage/index.js` (0 bytes) and `storage-provider/index.js` (525 bytes, a small file that only exports a `StorageService` instance; nothing imports it): nothing to keep.
