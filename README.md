# IEEE SB App

**One place to run an IEEE Student Branch and its societies.**

[![PR Checks](https://github.com/IEEE-CU/SB-APP/actions/workflows/pr-checks.yml/badge.svg?branch=main)](https://github.com/IEEE-CU/SB-APP/actions/workflows/pr-checks.yml)
[![Security scans](https://github.com/IEEE-CU/SB-APP/actions/workflows/security-scans.yml/badge.svg?branch=main)](https://github.com/IEEE-CU/SB-APP/actions/workflows/security-scans.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

[Features](#features) · [Quick start](#quick-start) · [Architecture](#architecture) · [Configuration](#configuration) · [Testing](#testing) · [Deployment](#deployment) · [Contributing](#contributing)

## Features

| Area                   | What you get                                                                                  |
| ---------------------- | --------------------------------------------------------------------------------------------- |
| **Activities**         | Events with registrations, calendar, projects, roadmap, tasks with templates and repeats      |
| **Administration**     | Societies, officers and appointments, activity reports, finance with approvals                |
| **Communication**      | Announcements, realtime channels and direct messages, presence, notifications                 |
| **Collaboration**      | Meeting notes, polls, shared whiteboard, importing from other tools                           |
| **Overview**           | Per-society dashboard and `Ctrl+K` search                                                     |
| **Access and control** | Role-based permissions, society-level data isolation, audit log, administrator password reset |

## Tech stack

| Part        | Stack                                                                  | Docs                                                                                           |
| ----------- | ---------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| `backend/`  | Node 24, Express 4, PostgreSQL 16 (Prisma 7), Socket.IO                | [`backend/README.md`](backend/README.md), [`docs/api-contract-v1.md`](docs/api-contract-v1.md) |
| `frontend/` | React 19, TypeScript, Vite 6, Tailwind, Zustand, TanStack Query        | [`frontend/README.md`](frontend/README.md)                                                     |
| `docker/`   | Dev PostgreSQL and Garage (S3-compatible storage); production services | [`docker/README.md`](docker/README.md)                                                         |

The repository is an npm-workspaces monorepo.

## Quick start

You need Node 24 (pinned in `.nvmrc`) and Docker.

```bash
git clone https://github.com/IEEE-CU/SB-APP.git
cd SB-APP
nvm use                                # or: fnm use
npm install                            # one install covers both workspaces
docker compose up -d --wait postgres   # local PostgreSQL 16 on port 5432
npm run dev                            # API on :5000, web app on :5173
```

Open http://localhost:5173.

`npm run dev` needs no `.env`. It creates a temporary database, seeds it and prints the development logins. The first run takes a few extra seconds to migrate a template database. To use another loopback PostgreSQL server, set `TEST_DATABASE_ADMIN_URL`.

> [!WARNING]
> Seeded accounts have known, short passwords. They are for development only. Never seed a persistent or production database.

## Commands

Run from the repository root.

| Command                                            | What it does                                                   |
| -------------------------------------------------- | -------------------------------------------------------------- |
| `npm run dev`                                      | Temporary database, seed data, API and web app                 |
| `npm run dev:backend` / `npm run dev:frontend`     | One side only (the backend needs a running PostgreSQL)         |
| `npm run lint` / `typecheck` / `test`              | Both workspaces (`test` runs the unit tests)                   |
| `npm run build`                                    | Production build of the web app                                |
| `npm run start`                                    | Start the backend against `backend/.env`                       |
| `npm run seed`                                     | Wipe and reseed a local database (refuses production targets)  |
| `npm run backup` / `npm run restore`               | Dump and restore the database ([details](#backup-and-restore)) |
| `docker compose up -d` then `npm run storage:init` | Development PostgreSQL and Garage S3 storage                   |

## Architecture

```mermaid
flowchart LR
    browser[Browser<br/>React app]
    subgraph backend[Backend]
        routes[Express routes<br/>auth, RBAC, society scope]
        realtime[Socket.IO<br/>rooms, typing, live updates]
        services[Services]
    end
    db[(PostgreSQL)]
    files[(Local disk or S3)]

    browser -- "HTTP /api/v1" --> routes
    browser <-- WebSocket --> realtime
    routes --> services
    realtime --> services
    services -- Prisma --> db
    services --> files
```

Backend code lives in `backend/src/`: `routes/` (one file per area), `services/` (business logic, permissions, presence, storage), `middleware/`, `db/`, `config/`, `utils/` and `scripts/` (seed, backup, restore, admin bootstrap).

### Access control

The backend enforces all three layers. The web app only hides what a user cannot use.

1. **Roles and permissions.** Each role has an access level per module. The full matrix is [`docs/rbac-matrix.json`](docs/rbac-matrix.json), and `backend/scripts/verify-rbac-seed.js` checks that the seed grants exactly that.
2. **Society scope.** Society roles see only their own society's data. Branch-level roles see the whole branch. Out-of-scope reads return 404, not 403.
3. **Realtime.** Socket rooms follow the same rules, and live sockets are re-checked when a role or appointment changes.

### Security

- Browser sessions use an `httpOnly`, `SameSite=Strict` cookie. Cookie-authenticated writes need a CSRF header.
- Passwords must be at least 15 characters. Sign-in is rate limited per IP and per account.
- CI runs secret scanning, dependency audits, CodeQL and Trivy.

To report a vulnerability, follow [`SECURITY.md`](SECURITY.md). Please do not open a public issue.

### File storage

`STORAGE_PROVIDER=local` (default, a folder on disk) or `s3` (Garage in development; AWS S3, R2 or B2 in production). Uploads and downloads are streamed. Setup is in [`docker/README.md`](docker/README.md).

## Configuration

`npm run dev` needs none. For anything else, copy `backend/.env.example` to `backend/.env`.

| Variable           | Notes                                                                      |
| ------------------ | -------------------------------------------------------------------------- |
| `DATABASE_URL`     | Required outside development. PostgreSQL connection string                 |
| `JWT_SECRET`       | Required. At least 32 random characters                                    |
| `FRONTEND_URL`     | Required in production (allowed browser origin)                            |
| `TRUST_PROXY`      | Required in production behind a reverse proxy; `true` and `*` are rejected |
| `STORAGE_PROVIDER` | `local` or `s3`, plus the `S3_*` values for `s3`                           |
| `REDIS_URL`        | Optional. Shares rate limits and realtime events between backend instances |
| `GEMINI_API_KEY`   | Optional, for AI insights                                                  |
| `ENABLE_CLUSTER`   | Leave unset. The server refuses to start with cluster mode on              |

The web app reads only `VITE_API_BASE_URL` (see `frontend/.env.example`).

## Testing

| Suite                | Command                                               | Needs                                                                       |
| -------------------- | ----------------------------------------------------- | --------------------------------------------------------------------------- |
| Backend unit         | `npm run test:unit -w backend`                        | Nothing                                                                     |
| Frontend unit        | `npm run test:unit -w frontend`                       | Node 24                                                                     |
| Backend integration  | `cd backend && node scripts/run-integration-tests.js` | PostgreSQL; `TEST_DATABASE_ADMIN_URL` must use `127.0.0.1`, not `localhost` |
| API contract         | `cd backend && npm run test:contract`                 | A running test server (`npm run start:test-server`) and PostgreSQL          |
| RBAC matrix vs. seed | `cd backend && node scripts/verify-rbac-seed.js`      | PostgreSQL                                                                  |
| S3 provider          | Set `S3_TEST_*`, then run the backend unit suite      | Garage running (see [`docker/README.md`](docker/README.md))                 |
| Browser (Playwright) | `cd frontend && node scripts/run-session-tests.cjs`   | PostgreSQL, and `npx playwright install chromium` once                      |

CI runs `verify` (lint, type check, unit, contract, RBAC and integration tests), `browser` (Playwright) and `security` jobs on every pull request. Path filters skip the parts a change does not touch.

## Deployment

`docker-compose.prod.yml` runs the web server (Caddy, with automatic HTTPS), the backend, a one-shot database migration, PostgreSQL, Redis, a scheduled backup job and, optionally, Garage storage. Only the web server publishes ports.

1. Copy `docker/env.example` to `.env` and fill in the secrets, `DATABASE_URL`, `FRONTEND_URL` and `SITE_ADDRESS`.
2. Run `docker compose -f docker-compose.prod.yml up -d --build`.
3. Create the first administrator with the [admin bootstrap](docker/README.md#production-admin-bootstrap).

> [!IMPORTANT]
> The project is pre-launch: a full production rehearsal has not been done. Before going live, set up an off-site backup copy and test a restore. Read the notes on [upgrades that cannot be undone](docker/README.md#upgrades-that-cannot-be-undone).

## Backup and restore

Both commands read `DATABASE_URL` from `backend/.env` and need the PostgreSQL 16 client tools, found in this order:

1. `PG_DUMP_BIN` and `PG_RESTORE_BIN`: absolute paths to the binaries.
2. `PG_DOCKER_CONTAINER`: a running PostgreSQL container that publishes the target port (local targets only).
3. `pg_dump` and `pg_restore` on your `PATH`.

```bash
npm run backup                                                      # writes backups/backup-<db>-<timestamp>.dump
ALLOW_DESTRUCTIVE_DB_OPS=<db name> npm run restore [-- <file>]      # default: newest dump in backups/
```

- `restore` overwrites the database, so it needs the exact database name. It always refuses production and hosted targets.
- A dump restores only into the database it came from, in one transaction: on any error nothing changes.
- Dumps contain password hashes. Keep `backups/` private (it is git-ignored).

Production backups run on their own schedule; see [`docker/README.md`](docker/README.md#backups).

## Contributing

1. Branch from `main`, keep the change focused and open a pull request. Don't push to `main`.
2. The **pre-commit** hook blocks secret-like files, runs TruffleHog if installed, audits dependencies when a workspace's package files change and formats staged code.
3. The **pre-push** hook runs the unit tests of the workspaces you changed. Don't bypass it.
4. Node 24 is pinned in `.nvmrc`, every `engines` field and CI. Change them together.
5. New endpoints need a society-scope check and an entry in `docs/rbac-matrix.json`. Keep the `{ success, data, meta }` response envelope from the [API contract](docs/api-contract-v1.md).

## Documentation

- [API contract](docs/api-contract-v1.md) and [access matrix](docs/rbac-matrix.json)
- [Roadmap](docs/roadmap.md) and [open work](docs/todo.md)
- [Security policy](SECURITY.md)

## License

[MIT](LICENSE) © IEEE CU
