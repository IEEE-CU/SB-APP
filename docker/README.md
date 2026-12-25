# Docker

## Dev (infra only; apps run on the host)

```
docker compose up -d          # postgres :5432 (POSTGRES_PORT=5433 if taken), garage S3 :3900
npm run storage:init          # one time, idempotent: garage layout + bucket + dev key
npm run dev                   # temporary Postgres database + frontend (needs the postgres container)
```

If you set `POSTGRES_PORT=5433`, `npm run dev` still connects to 5432 for its temporary database. Also set `TEST_DATABASE_ADMIN_URL=postgresql://sbapp:sbapp_dev_only@127.0.0.1:5433/postgres`.

`npm run dev -w backend` (nodemon, uses `backend/.env`) against the compose Postgres: set `DATABASE_URL=postgresql://sbapp:sbapp_dev_only@127.0.0.1:5432/sbapp` (use the port you set in `POSTGRES_PORT` if 5432 was taken) and `JWT_SECRET` in `backend/.env`. The compose database starts empty, so create its tables once first: `cd backend && npx prisma migrate deploy` (it reads `DATABASE_URL`). Without it, queries such as login fail.
Garage config is `docker/garage/garage.toml` (dev secrets only). Deleted objects free disk after ~10 min (lazy GC).

## Storage

`STORAGE_PROVIDER=local|s3` (see `backend/.env.example`). `s3` talks to Garage here; the same code works with AWS S3, R2, B2.
Test against Garage: `S3_TEST_ENDPOINT=http://127.0.0.1:3900 S3_TEST_BUCKET=sb-app S3_TEST_ACCESS_KEY_ID=... S3_TEST_SECRET_ACCESS_KEY=... npm run test:unit -w backend`.

## Production (`docker-compose.prod.yml`)

Services: `web` (Caddy: serves the built frontend, proxies `/api` and `/socket.io` to the backend, automatic HTTPS), `backend`, `migrate` (one-shot), `postgres`, `redis`, `backup` (weekly dumps), and optional `garage` (`--profile storage`). Only `web` publishes ports.

1. Copy `docker/env.example` to `.env`, fill `JWT_SECRET`, `POSTGRES_PASSWORD`, `REDIS_PASSWORD` (Redis refuses to start without it), `DATABASE_URL`, `FRONTEND_URL`.
2. For HTTPS set `SITE_ADDRESS=sb.example.org` and `FRONTEND_URL=https://sb.example.org`; open ports 80 and 443; point DNS at the server. Leave `SITE_ADDRESS=:80` for plain HTTP.
3. `docker compose -f docker-compose.prod.yml up -d --build`, then run the admin bootstrap below.

Build the images yourself with `docker build -f backend/Dockerfile .` and `docker build -f frontend/Dockerfile .` (both from the repo root).

### Backups

The `backup` service runs `pg_dump` (custom format) at start and then every `BACKUP_INTERVAL_HOURS` (default 168 = weekly) into the `backup-data` volume. Each dump is verified with `pg_restore --list` before it is kept; dumps older than `BACKUP_KEEP_DAYS` (35) are pruned. Its healthcheck turns unhealthy if the newest dump is older than two intervals.

Off-site copy (recommended; the volume lives on the same server): create `.env.backup` (git-ignored by the `.env*` rules; never commit it) with an rclone remote, for example for an S3-compatible bucket:

```
BACKUP_RCLONE_REMOTE=offsite:my-backup-bucket/sb-app
RCLONE_CONFIG_OFFSITE_TYPE=s3
RCLONE_CONFIG_OFFSITE_PROVIDER=Cloudflare
RCLONE_CONFIG_OFFSITE_ENDPOINT=https://<account>.r2.cloudflarestorage.com
RCLONE_CONFIG_OFFSITE_ACCESS_KEY_ID=...
RCLONE_CONFIG_OFFSITE_SECRET_ACCESS_KEY=...
```

Restore: copy a dump out (`docker compose -f docker-compose.prod.yml cp backup:/backups/<file> .`) and use `pg_restore --clean --if-exists -d <db>` against an empty or disposable database first. Test a restore before you rely on it.

### Storage

`STORAGE_PROVIDER=local` keeps uploads in the `storage-data` volume (not included in the database backups). For S3, point `S3_*` at AWS/R2/B2, or run the bundled Garage with `--profile storage`; Garage needs its layout, bucket and key created once (the dev helper `npm run storage:init` is dev-only) and `GARAGE_RPC_SECRET` set.

Never run `seed` against a persistent database: it creates known-password admin accounts.

### Production admin bootstrap

A fresh production database has no roles and no users. After `docker compose -f docker-compose.prod.yml up -d` (migrations applied), create the first admin once:

```bash
BOOTSTRAP_ADMIN_EMAIL=counselor@example.org      # your real address
read -rs BOOTSTRAP_ADMIN_PASSWORD; export BOOTSTRAP_ADMIN_EMAIL BOOTSTRAP_ADMIN_PASSWORD   # 15+ characters
docker compose -f docker-compose.prod.yml run --rm -e BOOTSTRAP_ADMIN_EMAIL -e BOOTSTRAP_ADMIN_PASSWORD backend node src/scripts/bootstrapAdmin.js
```

It creates the roles, permissions and role matrix (additive, safe to re-run) and one SB Branch Counselor with full access, in a single transaction with an audit entry. It refuses to run if any user already exists, so it cannot touch a live system; further admins are created inside the app. The password is read from the environment only and is never printed. Societies are not created: the admin adds them in the app. Set `BOOTSTRAP_ADMIN_NAME` to change the display name.

## Move data

Use `npm run backup` and `npm run restore` from the repo root (see "Backup and restore" in the root README). With the dev Postgres container running, no local install is needed:

```
PG_DOCKER_CONTAINER=sb-app-dev-postgres-1 npm run backup
```

## Production compose and migrations

`docker-compose.prod.yml` runs a one-shot `migrate` service (the `migrate` stage of `backend/Dockerfile`, which keeps the Prisma CLI) that applies pending migrations and exits. The backend waits for it to finish successfully, so a failed migration stops the deploy instead of starting the app on an old schema. Migrations only; the database is not seeded.

## Upgrades that cannot be undone

Migrations only go forward. `20261226090000_task_system` moves boards and personal tasks into the new task tables and drops the old ones.

1. Before deploying it, take a backup (`npm run backup`, or the latest dump from the `backup` service) and check the file is there.
2. To go back: stop the app, restore that dump, then start the previous release. Everything written after the dump is lost.
3. Once people have used the new release, fix problems with a new migration instead of restoring.
