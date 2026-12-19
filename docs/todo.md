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

### Frontend helpers, possibly redundant: review before using

| File | Note |
| --- | --- |
| `components/ui/TypingIndicator.tsx` | A live `components/messaging/TypingIndicator.tsx` also exists. Keep one and delete the other. |
| `components/ui/UserPresenceBadge.tsx`, `store/presenceStore.ts` | Presence events exist in `presenceService.js`. Wire the store to the socket events, or drop it. |
| `lib/permissions.ts` | Overlaps with live `lib/permissionLevels.ts`. Merge or delete. |
| `services/community.ts` | `/api/community/messages` exists. Check whether `CommunityPage` should use this wrapper. |

### Removed and not restored

Restore any of these with `git show 8b9b5a7:<path>`.

- `frontend/mock/` (json-server mock): the real backend replaced it, and keeping it needed an extra dev dependency.
- `backend/src/tests/` (5 manual storage scripts): replaced by the integration tests and the Garage S3 run.
- `backend/src/services/storage/index.js` and `storage-provider/index.js`: 0 bytes, nothing to keep.

