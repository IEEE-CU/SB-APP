# SB-APP agent rules

IEEE student branch management app. Express + Mongoose (`backend/`), React + TypeScript + Vite + Tailwind (`frontend/`).
Read this file and `plan.md` before any work. API envelopes, IDs and error codes: `docs/api-contract-v1.md` sections 2.1-2.6.

## Roles
- **Claude (orchestrator):** plans, designs RBAC and security, reviews diffs, runs tests, updates `plan.md`.
- **Gemini CLI:** implements one task from `plan.md` per run.
- **Claude Haiku:** small mechanical fixes and docs.

## Hard rules for implementers
1. Do only your task. Edit only the files listed under "Owns"; if another file is needed, stop and say so.
2. No `git` commands that change anything (no commit, checkout, reset, stash, push). The tree holds uncommitted work.
3. No installs, no deploys, no network calls to real services, no `.env` files, no secrets in code.
4. Never touch: `backend/src/utils/cache.js`, `backend/src/services/resolvePermissions.js`, `backend/src/controllers/rbac/*`, `digest.txt`.
5. Never weaken or delete a test to make it pass.
6. No fake or sample data in the UI. On failure show an error.
7. Keep the existing visual style and components.
8. End with: files changed, what was done, what was not done.

## Checks (run by the orchestrator)
- `cd backend && npm run test:unit && npm run lint`
- `cd frontend && npm run typecheck && npm run build`
