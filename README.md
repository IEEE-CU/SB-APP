<div align="center">

# IEEE SB App

**One place to run an IEEE Student Branch and all of its societies.**

Events, tasks, reports, finance, officers and chat, with each society seeing only what it should.

[![PR Checks](https://github.com/IEEE-CU/SB-APP/actions/workflows/pr-checks.yml/badge.svg?branch=main)](https://github.com/IEEE-CU/SB-APP/actions/workflows/pr-checks.yml)
[![Security scans](https://github.com/IEEE-CU/SB-APP/actions/workflows/security-scans.yml/badge.svg?branch=main)](https://github.com/IEEE-CU/SB-APP/actions/workflows/security-scans.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

![Node 24](https://img.shields.io/badge/Node-24-339933?logo=nodedotjs&logoColor=white)
![React 19](https://img.shields.io/badge/React-19-20232A?logo=react&logoColor=61DAFB)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white)
![Express 4](https://img.shields.io/badge/Express-4-000000?logo=express&logoColor=white)
![PostgreSQL 16](https://img.shields.io/badge/PostgreSQL-16-4169E1?logo=postgresql&logoColor=white)
![Prisma 7](https://img.shields.io/badge/Prisma-7-2D3748?logo=prisma&logoColor=white)
![Socket.IO](https://img.shields.io/badge/Socket.IO-010101?logo=socketdotio&logoColor=white)

[Features](#features) · [Screenshots](#screenshots) · [Quick start](#quick-start) · [Architecture](#architecture) · [Deployment](#deployment) · [Contributing](#contributing)

<br />

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/dashboard-dark.png">
  <img src="docs/screenshots/dashboard.png" alt="Dashboard with totals, upcoming events and a per-society table of events held, pending reports, overdue tasks and budget used" width="100%">
</picture>

</div>

## About

A student branch runs many societies at once. Each has its own officers, events, money and reporting duties, and the branch has to see all of it. This app keeps that work in one place:

- **Society officers** plan events, assign tasks, file activity reports and track their budget.
- **Branch officers and counselors** see every society side by side and approve what needs approval.
- **Administrators** manage accounts, roles and permissions, and can read the audit log.

## Features

### Plan and deliver

- **Events** from draft to approval to completion, with registrations and speakers
- **Projects** and a **roadmap** of milestones for each society
- **Tasks** in list, board and calendar views, with subtasks, checklists, comments and assignees
- **Templates and repeats** for work that recurs, plus an automatic report task when an event is completed
- **Calendar** combining events, task due dates and calendar entries

### Run the branch

- **Societies and officers**: rosters and appointments
- **Activity reports** with review
- **Finance**: income and expense entries, approvals, reversals and budget use
- **Dashboard** comparing societies by term

### Communicate and collaborate

- **Channels and direct messages** in realtime, with presence
- **Announcements** and a **notification inbox** with reminders
- **Meeting notes**, **polls** and a shared **whiteboard**
- **Import** from Slack and Todoist

### Find and control

- **Search** (`Ctrl+K`) across events, projects, tasks, messages, people and documents
- **Role-based access** per module, with data isolated between societies
- **Audit log** and administrator password reset

## Screenshots

All data shown is generated demo data.

<table>
  <tr>
    <td width="50%"><img src="docs/screenshots/tasks.png" alt="Task board with columns for to do, in progress, in review, on hold and done"><br /><sub><b>Task board</b></sub></td>
    <td width="50%"><img src="docs/screenshots/calendar.png" alt="Month calendar with events and task due dates"><br /><sub><b>Calendar</b></sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/screenshots/finance.png" alt="Society finance page with income, expenses, balance and a pending entry awaiting approval"><br /><sub><b>Finance</b></sub></td>
    <td width="50%"><img src="docs/screenshots/chat.png" alt="Chat with society channels and messages"><br /><sub><b>Chat</b></sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/screenshots/search.png" alt="Search dialog with results grouped by events, projects and documents"><br /><sub><b>Search</b></sub></td>
    <td width="50%"><img src="docs/screenshots/dashboard-dark.png" alt="Dashboard in dark mode"><br /><sub><b>Dark mode</b></sub></td>
  </tr>
</table>

## Quick start

You need [Node 24](.nvmrc) and Docker.

```bash
git clone https://github.com/IEEE-CU/SB-APP.git
cd SB-APP
nvm use                                # or: fnm use
npm install                            # one install covers both workspaces
docker compose up -d --wait postgres   # local PostgreSQL 16 on port 5432
npm run dev                            # API on :5000, web app on :5173
```

Open http://localhost:5173 and sign in with one of the development logins printed in the terminal.

`npm run dev` needs no `.env`. It creates a temporary database and fills it with demo data. The first run takes a few extra seconds to migrate a template database. To use another loopback PostgreSQL server, set `TEST_DATABASE_ADMIN_URL`.

> [!WARNING]
> Seeded accounts have known, short passwords. They are for development only. Never seed a persistent or production database.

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

```text
SB-APP/
├── backend/     Express API, Socket.IO, Prisma schema and migrations, tests
├── frontend/    React 19 + TypeScript single-page app, unit and browser tests
├── docker/      Caddy, backup job, Garage and environment templates
└── docs/        API contract, access matrix, roadmap, open work
```

| Part        | Stack                                                           | Docs                                       |
| ----------- | --------------------------------------------------------------- | ------------------------------------------ |
| `backend/`  | Node 24, Express 4, PostgreSQL 16 (Prisma 7), Socket.IO         | [`backend/README.md`](backend/README.md)   |
| `frontend/` | React 19, TypeScript, Vite 6, Tailwind, Zustand, TanStack Query | [`frontend/README.md`](frontend/README.md) |
| `docker/`   | Development PostgreSQL and Garage; production services          | [`docker/README.md`](docker/README.md)     |

### Access control

The backend enforces all three layers. The web app only hides what a user cannot use.

1. **Roles and permissions.** Each role has an access level per module. The full matrix is [`docs/rbac-matrix.json`](docs/rbac-matrix.json), and `backend/scripts/verify-rbac-seed.js` checks that the seed grants exactly that.
2. **Society scope.** Society roles see only their own society's data. Branch-level roles see the whole branch. Out-of-scope reads return 404, not 403.
3. **Realtime.** Socket rooms follow the same rules, and live sockets are re-checked when a role or appointment changes.

### Security

- Browser sessions use an `httpOnly`, `SameSite=Strict` cookie. Cookie-authenticated writes need a CSRF header.
- Passwords set in the app must be at least 15 characters. Sign-in is rate limited per IP and per account.
- CI runs secret scanning, dependency audits, CodeQL and Trivy.

To report a vulnerability, follow [`SECURITY.md`](SECURITY.md). Please do not open a public issue.

## Commands

Run from the repository root.

| Command                                            | What it does                                                   |
| -------------------------------------------------- | -------------------------------------------------------------- |
| `npm run dev`                                      | Temporary database, demo data, API and web app                 |
| `npm run dev:backend` / `npm run dev:frontend`     | One side only (the backend needs a running PostgreSQL)         |
| `npm run lint` / `typecheck` / `test`              | Both workspaces (`test` runs the unit tests)                   |
| `npm run build`                                    | Production build of the web app                                |
| `npm run start`                                    | Start the backend against `backend/.env`                       |
| `npm run seed`                                     | Wipe and reseed a local database (refuses production targets)  |
| `npm run backup` / `npm run restore`               | Dump and restore the database ([details](#backup-and-restore)) |
| `docker compose up -d` then `npm run storage:init` | Development PostgreSQL and Garage S3 storage                   |

## Configuration

`npm run dev` needs none. For anything else, copy `backend/.env.example` to `backend/.env`.

| Variable           | Notes                                                                      |
| ------------------ | -------------------------------------------------------------------------- |
| `DATABASE_URL`     | Required outside development. PostgreSQL connection string                 |
| `JWT_SECRET`       | Required. At least 32 random characters                                    |
| `FRONTEND_URL`     | Required in production (allowed browser origin)                            |
| `TRUST_PROXY`      | Required in production behind a reverse proxy; `true` and `*` are rejected |
| `STORAGE_PROVIDER` | `local` (default) or `s3` (Garage, AWS S3, R2, B2) with the `S3_*` values  |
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

## Roadmap

Planned next, among other things: forms that create records, and documents linked to events. See the [roadmap](docs/roadmap.md) and the [open work list](docs/todo.md).

## Contributing

1. Branch from `main`, keep the change focused and open a pull request. Don't push to `main`.
2. The **pre-commit** hook blocks secret-like files, runs TruffleHog if installed, audits dependencies when a workspace's package files change and formats staged code.
3. The **pre-push** hook runs the unit tests of the workspaces you changed. Don't bypass it.
4. Node 24 is pinned in `.nvmrc`, every `engines` field and CI. Change them together.
5. New endpoints need a society-scope check and an entry in `docs/rbac-matrix.json`. Keep the `{ success, data, meta }` response envelope from the [API contract](docs/api-contract-v1.md).

## License

Released under the [MIT License](LICENSE). © IEEE CU
