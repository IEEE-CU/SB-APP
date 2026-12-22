# syntax=docker/dockerfile:1
# Web image: builds the React app and serves it with Caddy, which also proxies /api and
# /socket.io to the backend and gets TLS certificates automatically for a real domain.
# Build from the repo root:  docker build -f frontend/Dockerfile .
FROM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY backend/package.json backend/
COPY frontend/package.json frontend/
RUN npm ci -w frontend --ignore-scripts
COPY frontend/ frontend/
RUN npm run build -w frontend

FROM caddy:2-alpine AS runtime
COPY docker/caddy/Caddyfile /etc/caddy/Caddyfile
COPY --from=build /app/frontend/dist /srv
EXPOSE 80 443
