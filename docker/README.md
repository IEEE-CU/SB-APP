# Running SB-APP with Docker

Containers: `mongo` (mongo:7.0, data in volume `mongo-data`), `backend` (node:22-alpine, API on 5000, internal), `frontend` (nginx:1.27-alpine, serves the UI and proxies `/api` and `/socket.io`).

## Run
```
cp docker/env.example .env      # set JWT_SECRET
docker compose up -d --build
docker compose --profile tools run --rm tools npm run seed   # optional demo data (replaces DB contents)
```
Open http://localhost:8080.

## Move data to another device
Full database dump (recommended):
```
docker compose exec -T mongo mongodump --db ieee_finance --archive --gzip > ieee_finance.archive.gz
# on the new machine, after `docker compose up -d`:
docker compose exec -T mongo mongorestore --archive --gzip --drop < ieee_finance.archive.gz
```
App-level JSON backup (written to `./backups/`, contains password hashes, keep private):
```
docker compose --profile tools run --rm tools npm run backup
docker compose --profile tools run --rm tools npm run restore -- <file>
```
Move the whole stack as images: `docker save sb-app-backend sb-app-frontend mongo:7.0 | gzip > sb-app-images.tar.gz`, then `docker load < sb-app-images.tar.gz` on the other machine (with this folder's compose file and `.env`).
