# Docker

## Dev (infra only; apps run on the host)
**One-time, if you ran the pre-rename stack (project `sb-app`):** stop its Mongo first, or the new one fails with `DBPathInUse` because both mount the same volume (`sb-app_mongo-data`, kept on purpose so your data survives). Find it with `docker ps --filter name=mongo`, then `docker stop <container>`. Never use `docker compose down -v` or `docker volume rm` here. If the old stack used a non-default `DB_NAME`, put that same name in `MONGODB_URI` (below, instead of `ieee_finance`), or the backend opens a different, empty database.

```
docker compose up -d          # mongo :27017 (MONGO_PORT=27018 if taken), garage S3 :3900
npm run storage:init          # one time, idempotent: garage layout + bucket + dev key
npm run dev                   # in-memory DB + frontend, no Docker needed at all
```
`npm run dev -w backend` (nodemon, uses `backend/.env`) against the compose Mongo: set `MONGODB_URI=mongodb://127.0.0.1:27017/ieee_finance` (use the port you set in `MONGO_PORT`, e.g. `27018`, if 27017 was taken) and `JWT_SECRET` in `backend/.env`.
Garage config is `docker/garage/garage.toml` (dev secrets only). Deleted objects free disk after ~10 min (lazy GC).

## Storage
`STORAGE_PROVIDER=local|s3` (see `backend/.env.example`). `s3` talks to Garage here; the same code works with AWS S3, R2, B2.
Test against Garage: `S3_TEST_ENDPOINT=http://127.0.0.1:3900 S3_TEST_BUCKET=sb-app S3_TEST_ACCESS_KEY_ID=... S3_TEST_SECRET_ACCESS_KEY=... npm run test:unit -w backend`.

## Production (draft, `docker-compose.prod.yml`)
Not ready: no frontend hosting/reverse proxy yet (nginx/Caddy added at hosting time), no production admin bootstrap, no storage service or backup job. Backend image builds from the repo root: `docker build -f backend/Dockerfile .`.
Never run `seed` against a persistent database: it creates known-password admin accounts.

## Move data
Use `npm run backup` and `npm run restore` from the repo root (see "Backup and restore" in the root README). With the dev Postgres container running, no local install is needed:
```
PG_DOCKER_CONTAINER=sb-app-dev-postgres-1 npm run backup
```
The Mongo `mongodump`/`mongorestore` commands no longer apply to this app.
