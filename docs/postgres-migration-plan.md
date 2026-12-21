# Plan: move the backend from MongoDB to PostgreSQL

Status: **proposal, nothing implemented.** Written on branch `docs/postgres-migration-plan`.
Decision needed from the owner before any code: see [Decisions to confirm](#decisions-to-confirm).

## 1. Why, and why now

The data in this app is relational. Measured on `main` after PR #37:

- 32 Mongoose models, about 1,830 lines of schema code.
- 61 `ref:` fields and 81 `.populate()` calls: the code already does joins by hand.
- Join-table models already exist: `RolePermission`, `EventRegistration`, `Appointment`, `Reaction`.
- Money lives in `Transaction`; society balances are sums of APPROVED rows (`routes/societies.js`,
  `services/ai/financialSummary.js`, `routes/dashboard.js`). That is a `SUM ... GROUP BY`.
- Only 6 aggregations, no `$lookup`, no text or geo indexes, no change streams.
- **Zero database transactions.** Approving a transaction, registering for a capacity-limited event,
  and assigning a role each touch several documents with no atomicity. Postgres gives this for free.
- The code relies on app-level checks for things a database enforces: 13 unique indexes, enum lists,
  required refs. Postgres foreign keys and `CHECK` constraints make orphans and bad states impossible.

Why now: there is no production data. The cost of switching is code and tests only. After launch
it also costs a data migration, downtime, and a rollback story. This is the cheapest the switch
will ever be.

Why not stay on Mongo: it works, and the switch costs 2 to 3 weeks. The case for switching is
integrity (foreign keys, transactions) and fewer hand-written joins, not speed. If the team would
rather ship sooner, staying is defensible; the integrity gaps above then go on the to-do list.

## 2. Scope

In scope: `backend/` data layer, seeds, backup and restore, tests, CI, compose files, docs.
Not in scope: frontend (the API contract does not change), Redis, S3/Garage, Socket.IO, auth model.

The API contract in `docs/api-contract-v1.md` stays identical. One exception: ids change shape
(section 4.2). The frontend treats ids as opaque strings, so it needs no change, but the
browser specs and some fixtures hard-code Mongo-style ids and must be checked.

## 3. Tool choice

Recommended: **Prisma** with PostgreSQL 16.

- Schema file is one readable place to review all 32 tables, which matters because the team does
  not yet understand the data model.
- Generated typed client, migrations (`prisma migrate`), seed hook.
- Alternative: **Drizzle** (lighter, closer to SQL, no codegen engine). Pick it if the team
  prefers writing SQL-shaped queries. Raw `pg` plus hand SQL is not recommended: too much boilerplate.

Installing either is a new dependency and needs the owner's permission first.

## 4. Design decisions

### 4.1 One database, including chat

Chat `Message`, `CommunityMessage`, `Conversation`, `Reaction` move to Postgres tables with indexes
on `(channelId, createdAt)`. At this app's scale that is fine and removes a second datastore.
Revisit only if message volume reaches tens of millions of rows.

### 4.2 Ids

Mongo ids are 24-character hex strings and the code validates with `isValidObjectId` in many
routes. Replace them with UUIDs (`uuid` default; UUIDv7 if ordering by id is wanted).
Work: replace each `isValidObjectId` check with one shared `isValidId` helper, then the 400 vs 404
behaviour for malformed ids must stay the same (the tests cover it).

### 4.3 Embedded arrays become tables or typed columns

- `Event.speakers`, `Event.images`: child tables `EventSpeaker`, `EventImage`.
- `Message` poll `options[].votes`: tables `PollOption`, `PollVote` with a unique `(optionId, userId)`.
- `BoardCard.assignees`, `BoardCard.blockedBy`: join tables with composite primary keys.
- `AuditLog.details`, `ReportSnapshot` payload: `jsonb` (these two are the only free-form fields).

### 4.4 Integrity rules written down, not implied

For every `ref:` choose and record the delete behaviour: `RESTRICT` (default), `CASCADE`
(only for true children such as sprint milestones, registrations of a deleted event) or `SET NULL`.
The audit log keeps its rows when a user is deleted (`SET NULL` plus a stored actor label).
This table is the main review artefact for the schema PR.

### 4.5 Enums

Use Postgres enums or `CHECK` constraints for the existing `enum:` lists (event status, task
status, transaction status, and so on). Adding a value later is one migration.

### 4.6 Money

`Transaction.amount` becomes `numeric(14,2)`, never float. Balance queries become SQL sums. Check
that the current Mongo code does not store floats that would not round-trip.

### 4.7 Transactions where there were none

Wrap in one DB transaction: transaction approval plus its audit row, role assignment plus its
audit row, event registration with capacity check (use `SELECT ... FOR UPDATE` on the event row),
and society creation with its default channels and roles.

### 4.8 Injection surface

`express-mongo-sanitize` becomes unnecessary; Prisma/Drizzle parameterise queries. Keep
`express-validator` on every body and query. Remove the sanitiser only after the tests pass.

## 5. Phases

Estimates assume one developer working full days. Each phase ends with its tests green and is
its own commit or PR.

1. **Foundation** (1 day). Add Postgres to `docker-compose.yml`, install the ORM, add a
   `db` module beside `config/database.js`, `.env.example` entries, health check reads Postgres.
2. **Schema** (2 days). Translate all 32 models into one schema file, with the delete-behaviour table
   from 4.4. First migration. Review as a PR on its own before any route changes.
3. **Test harness** (1 to 2 days). Replace `mongodb-memory-server` (details in section 6). Port the
   shared helpers in `backend/test/integration/helpers/` and `test/fixtures.js`. Nothing else yet.
4. **Seed and scripts** (1 day). Port `seed.js`, `clearData.js`, `testConnection.js`, `runWithMemoryDb.js`
   (renamed), `scripts/start-*-server.js`. The seeded dev and harness accounts must stay identical
   because the frontend Playwright harness depends on them.
5. **Modules, vertical slices** (6 to 8 days). Order: auth and users, roles and permissions (RBAC
   resolution is the riskiest read path), societies and terms, events and registrations, finance
   (transactions, dashboard, AI summary), projects, reports, sprints, tasks and boards, announcements,
   calendar, notes, opportunities, channels, messages, conversations, reactions, notifications, audit log.
   Rule: port a module, port its integration tests in the same commit, keep the suite green.
6. **Backup and restore** (DONE, `pg/5-browser-specs`; 1 day). `npm run backup` and `restore` become `pg_dump` and `pg_restore`
   (custom format), including the destructive-script guards that `destructive-scripts.test.js` covers.
7. **CI and compose** (1 day). Postgres service container in `.github/workflows/pr-checks.yml`; delete
   the Mongo binary cache and seed steps. Update `docker-compose.prod.yml` so prod runs Postgres with a
   private port, auth, and a named volume.
8. **Cleanup and docs** (1 day). Remove `mongoose`, `mongodb-memory-server`, `express-mongo-sanitize`,
   `MONGODB_URI`, `MONGOMS_*`. Update README, backend README, roadmap, to-do, api-contract id notes.
9. **Hardening pass** (2 days). Full backend suite, all frontend Playwright specs, a manual run through
   every page, Sonar scan, fresh-clone `docker compose up` test.

Total: 16 to 20 working days, about 3 to 4 weeks calendar if shared with other work.
The earlier 2 to 3 week figure holds only if nothing else is worked on in parallel.

## 6. Tests

The backend has 45 integration test files, plus unit and contract tests. They currently start
an in-memory Mongo. Replacement, in order of preference:

1. A real Postgres: the compose service locally, a service container in CI. Create one template
   database with migrations applied, then clone it per test file with
   `CREATE DATABASE ... TEMPLATE ...` (about 100 ms each). Files stay isolated and can run in parallel.
2. In-process Postgres (PGlite) if developers cannot run Docker. Faster to start, but a different
   engine build, so CI must still use real Postgres.

Rules for the port:
- Do not delete or loosen an assertion to make a test pass. Each test keeps its intent.
- Every `ref:` becomes a foreign key, so some fixtures that inserted dangling ids will now fail.
  Those are real bugs in the fixtures; fix the fixture.
- Add new tests for what Mongo could not do: a rolled-back transaction leaves nothing behind, and
  deleting a society follows the 4.4 table.
- The frontend session specs run against the real backend and are the end-to-end proof; all must pass.

## 7. Risks

1. **RBAC resolution** (`services/resolvePermissions.js`, `Appointment`, `RolePermission`): subtle,
   security-critical, many populates. Port with the existing authorization tests first, add a
   test per role in the seeded matrix (`verify-rbac-matrix.js` already exists).
2. **Populate-shaped responses.** Routes return nested objects the frontend reads. Prisma `include`
   or Drizzle relations must produce the same shape; the contract tests plus Playwright catch drift.
3. **Id format change** breaks any hard-coded id in tests or docs. Search first, fix in phase 3.
4. **Schedule.** 16 to 20 days is an estimate; the unknown is how many routes build queries
   dynamically from request filters. Count them in phase 1 and re-estimate.
5. **Big-bang temptation.** Do not merge a half-migrated backend. The branch stays green per slice;
   `main` only receives the finished migration. Running both databases side by side (dual-write) is not worth the
   complexity with no live data.

## 8. Rollback

Before launch: keep the final Mongo-based `main` as tag `pre-postgres`. If the migration stalls,
`main` is untouched until the migration branch is complete and green. After launch a rollback
would need a data export, which is the reason to do this before launch.

## 9. Definition of done

- Backend unit, contract, and integration suites green on Postgres in CI.
- All frontend Playwright session specs green.
- `docker compose up` on a fresh clone seeds and serves the app.
- No `mongoose`, `mongodb`, or `MONGO*` reference remains (`grep` is the check).
- `npm run backup` followed by `npm run restore` round-trips a seeded database.
- Docs updated; the to-do items for Mongo hosting and Mongo backups replaced by Postgres ones.

## Decisions to confirm

1. Go or no-go on switching at all.
2. Prisma (recommended) or Drizzle.
3. UUID ids, accepted as an API change (opaque strings to the frontend).
4. Permission to install the ORM and a Postgres client package.
5. Where Postgres will run in production (same host as the app, or a separate machine); this
   decides the backup and monitoring tasks in `docs/todo.md`.
