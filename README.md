# IEEE SB APP

Management app for an IEEE Student Branch and its societies: events, projects, tasks and boards, reports, announcements, finance, a community hub with realtime chat, and role-based access across the branch and each society.

npm-workspaces monorepo:

| Part        | Stack                                                        | Docs                                                                                           |
| ----------- | ------------------------------------------------------------ | ---------------------------------------------------------------------------------------------- |
| `backend/`  | Node 24, Express 4, PostgreSQL 16 (Prisma 7), Socket.IO, JWT | [`backend/README.md`](backend/README.md), [`docs/api-contract-v1.md`](docs/api-contract-v1.md) |
| `frontend/` | React 19, TypeScript, Vite 6, Tailwind, Zustand              | [`frontend/README.md`](frontend/README.md)                                                     |
| `docker/`   | Dev PostgreSQL + Garage (S3-compatible storage)              | [`docker/README.md`](docker/README.md)                                                         |

## Quick start (5 minutes)

```bash
nvm use            # Node 24, pinned in .nvmrc (fnm use works too)
npm install        # ONE install at the root covers both workspaces
docker compose up -d --wait postgres   # local PostgreSQL 16 on port 5432; waits until it is healthy
npx prisma generate --schema backend/prisma/schema.prisma   # once per clone (npm run dev also does it if missing)
npm run dev        # API on :5000 + Vite on :5173, temporary PostgreSQL database, seeded data
```

Open http://localhost:5173. `npm run dev` needs no `.env`, but it needs a local PostgreSQL server (the compose command above, or set `TEST_DATABASE_ADMIN_URL` to another loopback server). It clones a temporary database, seeds it, and prints the dev logins. Those accounts have known, short passwords. They exist for development only. Never seed a persistent or production database.

The first run migrates a template database, which takes a few seconds.

## Commands

Run from the repo root.

| Command                                            | What it does                                                                                                                                                                                                                                                                                                                                                                    |
| -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run dev`                                      | Everything: temporary PostgreSQL DB + seed + API + frontend                                                                                                                                                                                                                                                                                                                     |
| `npm run dev:backend` / `dev:frontend`             | One side only (the backend needs a running PostgreSQL and creates a temporary database)                                                                                                                                                                                                                                                                                         |
| `npm run lint` / `typecheck` / `test`              | Across both workspaces (`test` = unit tests)                                                                                                                                                                                                                                                                                                                                    |
| `npm run build`                                    | Production build of the frontend                                                                                                                                                                                                                                                                                                                                                |
| `npm run start`                                    | Start the backend for real (needs `backend/.env`)                                                                                                                                                                                                                                                                                                                               |
| `npm run seed`, `backup`, `restore`                | `seed` wipes and reseeds a local database (refuses production targets, `dbSafety`). `backup` writes a `pg_dump` custom-format file to `backups/` (git-ignored, contains password hashes); `restore` replays it in one transaction and only into the database it came from. Both need `pg_dump`/`pg_restore` 16 (`PG_DUMP_BIN`/`PG_RESTORE_BIN`, `PG_DOCKER_CONTAINER`, or PATH) |
| `docker compose up -d` then `npm run storage:init` | Dev PostgreSQL + Garage S3 storage                                                                                                                                                                                                                                                                                                                                              |

### Backup and restore

Both read `DATABASE_URL` from `backend/.env` and need the PostgreSQL 16 client tools (`pg_dump`, `pg_restore`), found in this order:

1. `PG_DUMP_BIN` and `PG_RESTORE_BIN`: absolute paths to the binaries.
2. `PG_DOCKER_CONTAINER`: name of a running Postgres container that publishes the target port (local targets only), e.g. `sb-app-dev-postgres-1`.
3. `pg_dump` and `pg_restore` on your PATH.

```
npm run backup                                  # writes backups/backup-<db>-<timestamp>.dump
ALLOW_DESTRUCTIVE_DB_OPS=<db name> npm run restore [-- <file>]   # default: newest .dump in backups/
```

- `restore` overwrites the target database, so it needs `ALLOW_DESTRUCTIVE_DB_OPS` set to the exact database name. It always refuses production and hosted targets.
- A backup only restores into the database it was taken from. It runs in one transaction: on any error nothing changes.
- Backups contain password hashes. Keep `backups/` private (it is git-ignored).

## How it fits together

```
 browser ──HTTP /api/v1──▶ Express routes ─▶ services ─▶ Prisma ─▶ PostgreSQL
    │                          │ auth (JWT) + RBAC + society scope
    └──Socket.IO──────────────▶ presenceService (rooms, typing, live updates)
                               files ─▶ storage provider: local disk | S3 (Garage/AWS/R2/B2)
```

Backend layout (`backend/src/`): `routes/` (one file per area), `services/` (business logic, permissions, presence, storage), `models/`, `middleware/`, `utils/`, `scripts/` (seed, backup, restore).

### Access control

Three layers decide what a user can see and do. The backend enforces all of them; the frontend only hides what the user can't use.

1. **Roles and permissions.** Each role grants a level per module (finance, events, projects, reports, community hub, members, announcements, dashboard, settings, roles/access). The full matrix is `docs/rbac-matrix.json`, and `backend/scripts/verify-rbac-seed.js` checks that the seed grants exactly that.
2. **Society scope.** Society roles (chair, vice chair, secretary, treasurer, webmaster, member, faculty advisor) only see their own society's data. Branch-level roles (SB chair, treasurer, counselor, and so on) see the whole branch. Out-of-scope reads return 404, not 403.
3. **Realtime.** Socket rooms are authorized with the same rules, and live sockets are re-checked when a role or appointment changes.

### File storage

`STORAGE_PROVIDER=local` (default, a folder on disk) or `s3` (Garage in dev; AWS S3, R2 or B2 in production). Uploads and downloads are streamed. Azure Blob was removed. Setup and bucket initialization are in `docker/README.md`.

## Configuration

Copy `backend/.env.example` to `backend/.env` for anything other than `npm run dev`. The ones that matter:

| Variable           | Notes                                                                                 |
| ------------------ | ------------------------------------------------------------------------------------- |
| `DATABASE_URL`     | Required outside dev. PostgreSQL connection string                                    |
| `JWT_SECRET`       | Required. Long and random; never reuse the example value                              |
| `FRONTEND_URL`     | Required in production (CORS origin)                                                  |
| `TRUST_PROXY`      | Required in production behind a reverse proxy; `true` and `*` are rejected            |
| `STORAGE_PROVIDER` | `local` or `s3`, plus `S3_*` values for `s3`                                          |
| `GEMINI_API_KEY`   | Optional, for AI insights                                                             |
| `ENABLE_CLUSTER`   | Leave unset. Cluster mode is not supported and the server refuses to start with it on |

Passwords must be at least 15 characters. Frontend config is just `VITE_API_BASE_URL` (`frontend/.env.example`).

## Testing

| Suite                          | Command                                                               | Needs                                                                                                                                 |
| ------------------------------ | --------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| Backend unit                   | `npm run test:unit -w backend`                                        | nothing                                                                                                                               |
| Frontend unit                  | `npm run test:unit -w frontend`                                       | Node 24                                                                                                                               |
| Backend integration (48 files) | `cd backend && node scripts/run-integration-tests.js`                 | a running PostgreSQL (`docker compose up -d postgres`); `TEST_DATABASE_ADMIN_URL` must use host `127.0.0.1` (`localhost` is rejected) |
| API contract                   | `cd backend && npm run test:contract`                                 | a running test server (`npm run start:test-server`), which needs a running PostgreSQL (`docker compose up -d --wait postgres`)        |
| RBAC matrix vs seed            | `cd backend && node scripts/verify-rbac-seed.js`                      | a running PostgreSQL (`docker compose up -d postgres`)                                                                                |
| S3 provider                    | set `S3_TEST_*` (see `docker/README.md`), then the backend unit suite | Garage running                                                                                                                        |
| Browser (Playwright)           | `cd frontend && node scripts/run-session-tests.cjs`                   | self-contained (own DB + servers); needs `npx playwright install chromium` once                                                       |

CI (`.github/workflows/pr-checks.yml`) runs three jobs on every PR: `verify` (lint, typecheck, unit, contract, RBAC, integration), `browser` (Playwright) and `security` (dependency and secret checks). Path filters decide which parts run; changing `package.json`, the lockfile or `.nvmrc` runs everything.

## Contributing

1. Branch from `main`, keep changes focused, open a PR. Don't push to `main`.
2. **Pre-commit (Husky):** blocks staged secret-like files, runs TruffleHog if installed, runs `npm audit` when package files change, and formats staged files with Prettier.
3. **Pre-push:** runs the lint, typecheck and backend test checks (about 70 seconds). Don't bypass it.
4. Node is pinned to 24 in `.nvmrc`, every `engines` field and CI. Change them together.
5. `package.json` has an `overrides` entry that pins `css-what` to 8.1.0 under `css-select` and `cheerio-select`. It clears three `npm audit` advisories and must stay until `cheerio` upstream moves to `css-what` 8.
6. New endpoints need a society-scope check and an entry in `docs/rbac-matrix.json`. Keep the `{ success, data, meta }` response envelope from `docs/api-contract-v1.md`.

## Deploying

Not production-ready yet. `docker-compose.prod.yml` is a draft. Known gaps:

- No reverse proxy or frontend hosting (nginx/Caddy to be added).
- The seed script creates known-password accounts, so it must never run against a persistent database. Create the first admin with `bootstrap:admin` instead (see "Production admin bootstrap" in `docker/README.md`).
- Storage service and backups are not part of the compose file. Backups are planned weekly to a separate server.
- S3/Garage has been tested only through unit tests so far, not end to end.

Before launch you need: `TRUST_PROXY`, `FRONTEND_URL`, a strong `JWT_SECRET`, a storage backend, and a tested restore.

## More docs

- `docs/api-contract-v1.md`: API contract. `docs/rbac-matrix.json`: access matrix.
- `docs/roadmap.md`: product plans.

## License

See [`LICENSE`](LICENSE).
