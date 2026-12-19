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

## Removed unused frontend code

Built but never imported or routed. Deleted from the tree, restore with `git show 8b9b5a7:<path>`.

- `frontend/src/components/board/VisualRoadmap.tsx`
- `frontend/src/components/canvas/` (`CollaborativeCanvas.tsx`, `CollaborativeCanvasView.tsx`, `NoteEditor.tsx`)
- `frontend/src/components/channels/PollCard.tsx`
- `frontend/src/components/layout/NotificationDrawer.tsx`
- `frontend/src/components/ui/ImportModal.tsx`, `TypingIndicator.tsx`, `UserPresenceBadge.tsx`
- `frontend/src/lib/permissions.ts`
- `frontend/src/services/community.ts`, `googleDriveService.ts`
- `frontend/src/store/presenceStore.ts`
- Also removed: `frontend/mock/` (json-server mock), `backend/src/tests/` (manual storage scripts), `frontend/public/icons.svg`, two empty or unused storage `index.js` files.
