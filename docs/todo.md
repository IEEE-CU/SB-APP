# TODO tracker

Placeholders that exist in the code on purpose, plus follow-ups from the audits. Update this file when an item is built or dropped.

## Placeholder stubs (kept, not mounted)

| Item                  | Where                                                                                                                | State                                                                                                                                                                                                                  |
| --------------------- | -------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Email delivery        | `backend/src/routes/email.js`, `controllers/emailController.js`, `services/email/EmailService.js`, `config/email.js` | `send()` throws TODO. Route not mounted in `server.js`.                                                                                                                                                                |
| PDF generation        | `backend/src/routes/pdf.js`, `controllers/pdfController.js`, `services/pdf/PdfService.js`                            | Generate and preview throw TODO. Route not mounted.                                                                                                                                                                    |
| Backup service        | `backend/src/services/backup/BackupService.js`                                                                       | Throws TODO. Real backup is `backend/src/scripts/backup.js` (`npm run backup`) and the weekly `backup` compose service. Nothing calls this class; delete the stub (or wire an admin-triggered backup to it if wanted). |
| Storage HTTP handlers | `backend/src/services/storage/StorageService.js` (`upload`, `remove`, `list` handlers)                               | Throw TODO. The `/storage` router stays unmounted until it has auth (AUD-001, guarded by `test/unit/storage-unmounted.test.js`).                                                                                       |

## Follow-ups

| Item                                                     | Notes                                                                                                                                                                                                                                                                                                                                                                                                                              |
| -------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Remove the `mysql2` override                             | Root `package.json` forces `mysql2` 3.27 (pulled by Prisma dev tooling, GHSA-f763-mv98-7rv9). Remove it once Prisma releases a version with the fix, then re-run `npm audit`.                                                                                                                                                                                                                                                      |
| Pin Docker images to digests                             | Compose and Dockerfiles still use floating tags (`redis:7-alpine`, `node:24-alpine`, `caddy:2-alpine`). GitHub Actions are pinned to SHAs and Dependabot bumps them. Pin images to digests and add the `docker` ecosystem to Dependabot (about 30 minutes).                                                                                                                                                                        |
| Read-only root filesystems and non-root Caddy            | The prod compose drops all capabilities and sets `no-new-privileges`, but containers still have writable root filesystems and `web` (Caddy) runs as root (`.trivyignore` DS-0002). Add `read_only: true` plus tmpfs for each service and test each one (about 2 hours, needs a working local image build).                                                                                                                         |
| Disconnect sockets when a user is deleted or deactivated | No delete or deactivate feature exists today. When one is added, call `disconnectUserSockets` so open sockets die with the account (token revocation already covers HTTP).                                                                                                                                                                                                                                                         |
| Breached-password check (optional)                       | Reject passwords found in public breach lists at set and change time (for example the k-anonymity range API). Decide whether the extra outbound call is wanted.                                                                                                                                                                                                                                                                    |
| Run the bootstrap through the prod compose               | `npm run bootstrap:admin` is tested against Postgres (integration), but the documented `docker compose -f docker-compose.prod.yml run ... backend node src/scripts/bootstrapAdmin.js` command has not been run end to end.                                                                                                                                                                                                         |
| Production compose, reverse proxy, TLS                   | Built: Caddy `web` service (static site, `/api` and `/socket.io` proxy, automatic HTTPS), `backup` service, optional Garage. Static serving and proxy tested locally; the full stack has not been booted on a real server or domain, and the backend and backup images could not be built on the dev machine (TLS interception). Needs the real domain and server.                                                                 |
| Weekly cloud backups                                     | `backup` service dumps weekly, verifies and prunes (tested). Still needed: an off-site target and credentials in `.env.backup` (rclone copy untested), and a restore rehearsal from a real dump.                                                                                                                                                                                                                                   |
| Branch protection on `main`                              | On: `verify` and `security` must pass. Left: make `browser` required too, and decide whether administrators may bypass (they can today). Needs repo admin.                                                                                                                                                                                                                                                                         |
| Authenticated streaming upload endpoint                  | Current multer memory upload caps at 10 MB. Needed for big files.                                                                                                                                                                                                                                                                                                                                                                  |
| Install `trufflehog` locally                             | The pre-commit secret scan is skipped when the binary is missing, so secrets are only checked in CI. Needs a download and approval (about 10 minutes).                                                                                                                                                                                                                                                                             |
| Repo hygiene files                                       | Missing: `.github/CODEOWNERS`, a PR template, `CONTRIBUTING.md`, `.editorconfig`. CODEOWNERS plus branch protection makes reviews enforceable (about 1 hour for all).                                                                                                                                                                                                                                                              |
| Frontend has no unit tests                               | No `*.test.*` files under `frontend/src`. Start with the TanStack Query hooks and the auth and permission helpers (about 1 day for a first set).                                                                                                                                                                                                                                                                                   |
| Replace `console.log` in the backend                     | 11 files under `backend/src` still call `console.log`. Move them to the shared logger so output is structured and can be silenced (about 2 hours).                                                                                                                                                                                                                                                                                 |
| Accessibility pass                                       | 14 `<input>` elements but 8 `<label>` elements, so some inputs may lack an accessible name. No `prefers-reduced-motion` handling although `framer-motion` animates widely. Audit and fix (about 2 hours).                                                                                                                                                                                                                          |
| Page titles and meta description                         | `document.title` is never set and `index.html` has no description, so every tab reads the same. Set a title per route (about 1 hour).                                                                                                                                                                                                                                                                                              |
| Landing page: blank first paint                          | The first screenshot after loading `/` is fully white; it renders about 3 seconds later. Likely a pre-hydration or entrance-animation flash. Show the hero immediately (about 1 hour).                                                                                                                                                                                                                                             |
| Landing page: translucent sticky header                  | Scrolling lets section text and blue buttons show through the nav bar behind the links. Give the header an opaque or blurred background (about 30 minutes).                                                                                                                                                                                                                                                                        |
| Notification follow-ups                                  | Mentions are not covered. No email or push: people see notifications only in the app.                                                                                                                                                                                                                                                                                                                                              |
| Remove `any` types in the frontend                       | 46 uses of `any` weaken `npm run typecheck`. Replace with real types, starting with API payloads (about 3 hours).                                                                                                                                                                                                                                                                                                                  |
| Channel list "All units" view                            | For branch-wide roles the channel list with no unit selected shows only the first society's channels (old behaviour, kept). Channels in other units appear after picking that unit. Decide whether to list all (about 30 minutes).                                                                                                                                                                                                 |
| Forbidden project shows generic error                    | Opening another unit's project as a scoped office-bearer shows "Something went wrong" instead of a not-allowed message. Access is correctly blocked (about 20 minutes).                                                                                                                                                                                                                                                            |
| Real Postgres plus Garage run                            | Manually exercised on Postgres: S3 service layer on Garage (upload/list/download/delete OK), finance API (create, self-approve denied, approve, double-approve and edit-after-approval rejected, reversal, balance, scoping), change-password (old 401, new 200). Not covered: S3 over HTTP (storage router is unmounted, AUD-001) and finance UI (none exists). Admin can approve their own reversal; chairs cannot self-approve. |
| Logout in another tab can clear a newer session cookie   | Logout deletes the `sb_session` cookie by name, so a slow logout response from one tab can remove the cookie a login in another tab just set. The tab that logs out now waits for the server, which removes the same-tab case; the cross-tab case would need a session id the server can compare (about 2 hours).                                                                                                                  |
| Dialogs: keyboard focus and saving state                 | The shared `Modal` does not move or restore focus. While saving, forms are `inert`, so screen readers lose the status, and a request with no timeout leaves the dialog open (reload to leave).                                                                                                                                                                                                                                     |
| Rich text looks plain on read pages                      | Announcement, report and note pages use `prose` classes but the typography plugin is not installed, so headings and bullets are unstyled. Share the editor classes.                                                                                                                                                                                                                                                                |

## When we run more than one backend

Needed only once the app is scaled to several backend instances.

| Item                                  | Notes                                                                                                                                                                                                                             |
| ------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Online status across instances        | `presence:list` reads only this instance's connections, so members connected elsewhere show no badge until their status changes. Collect the list across instances (`fetchSockets` with the Redis adapter, status kept in Redis). |
| Live permission re-checks per process | `reauthorizeLiveSockets` sees only this instance's sockets. Publish access changes so every instance re-checks its own.                                                                                                           |

## MongoDB to PostgreSQL migration (branch `migration/postgres`)

Migration finished and merged (phases 1-9). The original plan doc was removed; it is in git history. Decided: go, Prisma, UUID ids, real DB transactions for every multi-write operation. This section holds the gates that must be true before merging to `main`.

### Progress snapshot (update this as you go)

All routes, scripts, CI, backup/restore and the Mongo dependency removal are done on `main` (phases 1 to 8). Phase 9 checks run on 2026-12-21 against `main` c62f4bc: integration suite 49/49 files, unit 459 pass (1 skipped), browser specs 15/15, lint 0 errors, typecheck clean, `mongoose`/`mongodb`/`MONGO` grep finds only historical comments, and a fresh clone (`npm ci`, Postgres on a spare port, migrate + seed, API boot) answers `/api/v1/health` with the database connected. The manual UI run through every page passed and the migration plan doc is removed. Still open: Sonar scan (needs a token) and the hosting decisions (domain, server, off-site backup target). The prod compose now runs `prisma migrate deploy` through a one-shot `migrate` service before the backend starts (verified on an empty database: 41 tables, backend healthy).

Local run `docker compose up -d postgres`, then `node scripts/run-integration-tests.js <file>` from `backend/` (the harness creates and drops its own database).

### Gate 1: RBAC must be proven, not assumed

Status: done. The RBAC matrix check, the access-check and permission integration suites, and the route-guard test all pass on Postgres (integration 49/49 on 2026-12-21). Kept below as the standard any RBAC change must still meet.

RBAC (roles, permissions, appointments, society scope) is the most security-critical read path and the hardest to port. It is not done until every item below has a test that fails when the behaviour is broken:

1. Every seeded role is checked against the expected permission matrix (`backend/scripts/verify-rbac-matrix.js` is the starting point), on Postgres, with the result compared to the Mongo baseline recorded before the port.
2. Society scope: a user with a role in society A is denied society B's data, for every module, with that route's existing status (for example `GET /events/:id` keeps its 404 so the event's existence stays hidden) (finance, events, projects, tasks, announcements, channels, notes, reports).
3. Appointments: only approved appointments grant access; pending and ended appointments do not, including the moment an appointment ends.
4. Role changes take effect on the next request (session revocation and permission cache), and a deleted role or user leaves no access behind.
5. No route is reachable without a permission check: an automated test lists every mounted route and fails on any that has neither a guard nor an explicit public marker.
6. Negative tests exist next to every positive one (the wrong role is refused, not just the right role allowed).

### Gate 2: atomicity must be proven

Status: done. The forced-failure and concurrency tests exist in the integration suite and were mutation-checked. Kept below as the standard for new multi-write operations.

Each operation below runs in one database transaction, and has a test that forces a failure halfway and checks nothing was written: transaction approval plus its audit row, role assignment plus its audit row, event registration plus its audit row (the app has no seat limit today, so the race that matters is the same person registering twice: eight parallel requests, exactly one wins; `event-registration-index.integration.test.js`; a real capacity limit would be a new feature and is not part of this migration), society creation with its default channels and roles, and any other route that writes more than one row.

### Gate 3: the rest

Status: done (verified in phase 9, 2026-12-21).

Backend unit, contract and integration suites green on Postgres in CI; every frontend browser spec green; a fresh clone starts with `docker compose up`; no `mongoose`, `mongodb` or `MONGO` reference remains (done in phase 8); `backup` then `restore` round-trips a seeded database.

## Scaling and caching: what is done and what is not

Done: with `REDIS_URL` set, rate-limit counters, the Socket.IO adapter, permission-cache invalidation and the nightly scrape lock are shared between instances. Without it the app runs as before on one process.

Done: the frontend reads through TanStack Query (`frontend/src/queries`, `lib/queryClient.ts`). Cache keys include the login token and society, writes go through `useWrite` and invalidate related reads, and `lib/apiCache.ts` is gone. Edit-form prefill, societies and permissions also read through the cache. Detail pages open from the cached list row and rows warm the record on hover. Lists keep the previous rows (dimmed) while the next page loads, never across a society or login change. Refresh failures, offline, forbidden and ended-session messages come from one place (`lib/queryErrors.ts`); any 401 except a password check ends the session. Channels and chat messages are cached and socket events patch the cache (`queries/messageCache.ts`). Notifications are cached and patched the same way (`queries/notificationCache.ts`). Still outside the cache: community page messages and presence.

| Item                    | Notes                                                                                                                                                                                                                                                                                                                                     |
| ----------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Presence and typing     | `services/presenceService.js` keeps `userSockets` and `socketUserMap` in process memory and scans local rooms. Until this moves to Redis or adapter-aware calls (`fetchSockets`, rooms per user), `ENABLE_CLUSTER` and running more than one backend instance stay unsupported.                                                           |
| Redis failure behaviour | The Redis client rejects commands at once when disconnected and gives up on a silent command after 5 s. With Redis down, the general rate limit lets requests through; login, registration and AI requests return an error (fail closed). Confirm that is the wanted trade-off, and test it against a stopped Redis before relying on it. |

## Notifications: how they work

`backend/src/services/notifications.js` holds the rules. A producer calls `notify(tx, ...)` inside the transaction that makes the change and `deliver(io, rows)` after it commits, so a notification exists exactly when the change was saved. The person who acted is never told.

| Type           | When                                                    | Who is told                                           |
| -------------- | ------------------------------------------------------- | ----------------------------------------------------- |
| `announcement` | Published                                               | Its audience (everyone, leadership, or the society)   |
| `event`        | Date, time or venue changed, or event cancelled         | People registered, for events that are not over       |
| `report`       | Submitted / approved                                    | The society's approvers / the author                  |
| `appointment`  | Proposed / approved / turned down / ended               | Approvers / officer and proposer / proposer / officer |
| `appointment`  | Role reassigned by an administrator                     | That user                                             |
| `assignment`   | Added to a board card                                   | The people newly assigned                             |
| `reply`        | Someone replied to a message                            | The message's author, if still in the society         |
| `message`      | New direct message (one per conversation until read)    | The other person                                      |
| `reminder`     | Today or tomorrow: event, unfinished task or board card | People registered / owner / assignees                 |
| `finance`      | Transaction approved or rejected                        | Its creator                                           |

Where nobody in the society can approve, the super admins are told. The bell (`components/layout/NotificationDrawer.tsx`) reads through `queries/notifications.ts`. Live events go to the room `user:<id>`, which also works across instances with the Redis adapter.

The `/notifications` page has filters and bulk read, unread and delete (`POST /notifications/bulk`). `services/reminders.js` runs hourly from `server.js`; `sent_reminders` records what was sent, so nobody is reminded twice and a changed date reminds again. Read notifications are deleted after 90 days.

## Built but not wired in

Audited again after the screens for polls, notes, roadmap, presence, import, whiteboard, finance, society rosters, admin, registrations, report approval and calendar editing were built.

| What                                                              | Why it is not wired                                                            |
| ----------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| `services/googleDriveService.ts` (Drive export)                   | Needs a Google client ID in env, and a decision that Drive export is wanted.   |
| `/api/v1/storage/*` (upload, list, download, delete)              | No screen uploads files yet; needs a decision on where files are attached.     |
| `controllers/emailController.js`, `controllers/pdfController.js`  | Placeholder stubs (see above).                                                 |
| `PATCH /societies/:id/logo` and `/signature`, `/institution/logo` | Nothing in the UI or in a PDF shows these images yet.                          |
| `/community/messages`, `/dashboard/society/:societyId`            | Older endpoints replaced by channels and `/dashboard`. Candidates for removal. |
| `components/canvas/CollaborativeCanvas.tsx`                       | Superseded by `CollaborativeCanvasView.tsx`. Candidate for removal.            |
| `POST /roles`, `POST /permissions`                                | New positions and permissions come from the seed; no screen creates them.      |

### Removed and not restored

Restore any of these with `git restore --source=8b9b5a7 -- <repo-relative path>` (for example `frontend/mock` or `backend/src/tests`).

- `frontend/mock/` (json-server mock): the real backend replaced it, and keeping it needed an extra dev dependency.
- `backend/src/tests/` (5 manual storage scripts): replaced by the integration tests and the Garage S3 run.
- `components/ui/TypingIndicator.tsx`: duplicate of the live `components/messaging/TypingIndicator.tsx`, which is wired to `typing:update`.
- `lib/permissions.ts`: duplicate of the live `lib/permissionLevels.ts` and `usePermissions`.
- `services/community.ts`: `CommunityPage` uses `channelsService`. The `/api/community/messages` backend route is still there.
- `backend/src/services/storage/index.js` (0 bytes) and `storage-provider/index.js` (525 bytes, a small file that only exports a `StorageService` instance; nothing imports it): nothing to keep.
