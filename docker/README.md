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

## Production (draft, `docker-compose.prod.yml`)

Not ready: no frontend hosting/reverse proxy yet (nginx/Caddy added at hosting time), no storage service or backup job. Backend image builds from the repo root: `docker build -f backend/Dockerfile .`.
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
