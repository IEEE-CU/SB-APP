# TODO tracker

Placeholders that exist in the code on purpose, plus follow-ups from the audits. Update this file when an item is built or dropped.

## Placeholder stubs (kept, not mounted)

| Item | Where | State |
| --- | --- | --- |
| Email delivery | `backend/src/routes/email.js`, `controllers/emailController.js`, `services/email/EmailService.js`, `config/email.js` | `send()` throws TODO. Route not mounted in `server.js`. |
| PDF generation | `backend/src/routes/pdf.js`, `controllers/pdfController.js`, `services/pdf/PdfService.js` | Generate and preview throw TODO. Route not mounted. |
| Backup service | `backend/src/services/backup/BackupService.js` | Throws TODO. Real backup today is `backend/src/scripts/backup.js` (`npm run backup`). Decide: wire the script in here, or delete the stub. |
| Storage HTTP handlers | `backend/src/services/storage/StorageService.js` (`upload`, `remove`, `list` handlers) | Throw TODO. The `/storage` router stays unmounted until it has auth (AUD-001, guarded by `test/unit/storage-unmounted.test.js`). |

## Follow-ups

| Item | Notes |
| --- | --- |
| Production admin bootstrap | Seeded admins have short passwords. Create the first admin from env vars in prod. |
| Production compose, reverse proxy, TLS | `docker-compose.prod.yml` is a draft. |
| Weekly cloud backups | Needs the target server details. |
| Branch protection on `main` | Not set, so CI blocks nothing. Needs repo admin. |
| Authenticated streaming upload endpoint | Current multer memory upload caps at 10 MB. Needed for big files. |
| Real MongoDB plus Garage run | Only tested with in-memory Mongo. |

## Scaling and caching: what is done and what is not

Done: with `REDIS_URL` set, rate-limit counters, the Socket.IO adapter, permission-cache invalidation and the nightly scrape lock are shared between instances. Without it the app runs as before on one process.

| Item | Notes |
| --- | --- |
| Presence, typing and notification delivery | `services/presenceService.js` keeps `userSockets` and `socketUserMap` in process memory and scans local rooms. Until this moves to Redis or adapter-aware calls (`fetchSockets`, rooms per user), `ENABLE_CLUSTER` and running more than one backend instance stay unsupported. |
| TanStack Query migration (frontend) | Separate, planned piece of work, not started. Replaces the hand-written `lib/apiCache.ts`: per-query stale time, request dedupe, key-based invalidation after writes, retries. Touches every page that fetches data, so migrate one page at a time, starting with the dashboard and lists, then delete `apiCache.ts`. Estimate 2 to 3 days. |
| Redis failure behaviour | With Redis down, the general rate limit lets requests through; login, registration and AI requests return an error (fail closed). Confirm that is the wanted trade-off. |

## Built but not wired in (kept on purpose)

These components exist in `frontend/src/` but no route or component imports them yet. They were kept so nobody rebuilds them from scratch.

### Frontend ready, backend ready: only the UI wiring is missing

| File | Backend that already exists | To do |
| --- | --- | --- |
| `components/channels/PollCard.tsx` | `POST /api/channels/messages/:id/poll/vote`, poll field on `Message` | Render in `ChannelChatFeed`, add a poll-create form, call the vote endpoint. |
| `components/layout/NotificationDrawer.tsx` | `GET /api/notifications`, `PATCH /:id/read`, `PATCH /read-all` | Mount in `Layout` with a bell button, fetch and mark read. |
| `components/ui/ImportModal.tsx` | `POST /api/importers/slack` and `/todoist` | Add an admin screen that opens it and posts the parsed file. |
| `components/canvas/CollaborativeCanvas.tsx` | `canvas:draw` relay in `presenceService.js` (room `channel:<id>`) | Mount on a channel page. Strokes are relayed only, not saved. |

### Frontend ready, backend NOT built: needs backend work first

| File | Missing backend | To do |
| --- | --- | --- |
| `components/canvas/CollaborativeCanvasView.tsx` | Socket handlers `canvas:join`, `canvas:update`, `canvas:sync` and a canvas model to save elements | Build the handlers and model, then mount it. |
| `components/canvas/NoteEditor.tsx` | A notes model and CRUD routes (it calls `onSave(title, html)`) | Build the notes API, then mount it. |
| `components/board/VisualRoadmap.tsx` | A sprint and milestone model and routes (it takes `sprints` and `milestones` props) | Build the model and routes, then feed it. |
| `services/googleDriveService.ts` | None needed: it runs in the browser with `gapi`. Needs a Google client ID in env. | Decide if Drive export is wanted, then add the client ID and a button. |

### Presence UI (kept)

| File | Note |
| --- | --- |
| `components/ui/UserPresenceBadge.tsx`, `store/presenceStore.ts` | The backend already emits `presence:update` (`presenceService.js`), but no frontend code listens. To do: subscribe the store to that event and show the badge next to user names. |

### Removed and not restored

Restore any of these with `git show 8b9b5a7:<path>`.

- `frontend/mock/` (json-server mock): the real backend replaced it, and keeping it needed an extra dev dependency.
- `backend/src/tests/` (5 manual storage scripts): replaced by the integration tests and the Garage S3 run.
- `components/ui/TypingIndicator.tsx`: duplicate of the live `components/messaging/TypingIndicator.tsx`, which is wired to `typing:update`.
- `lib/permissions.ts`: duplicate of the live `lib/permissionLevels.ts` and `usePermissions`.
- `services/community.ts`: `CommunityPage` uses `channelsService`. The `/api/community/messages` backend route is still there.
- `backend/src/services/storage/index.js` and `storage-provider/index.js`: 0 bytes, nothing to keep.

