# syntax=docker/dockerfile:1
# Build from the repo root:  docker build -f backend/Dockerfile .
FROM node:24-alpine AS build
ENV NODE_ENV=production
WORKDIR /app
# Workspace manifests first so the dependency layer is cached.
COPY package.json package-lock.json ./
COPY backend/package.json backend/
COPY frontend/package.json frontend/
# The schema must be present before the client is generated.
COPY backend/prisma/ backend/prisma/
# The Prisma CLI is a devDependency: install everything, generate the client, then prune.
RUN npm ci -w backend --ignore-scripts \
 && npx prisma generate --schema backend/prisma/schema.prisma
COPY backend/ backend/
RUN chown -R node:node /app

# One-shot migration image: keeps the Prisma CLI (a devDependency) that the runtime image prunes.
# docker-compose.prod.yml runs it before the backend starts:  prisma migrate deploy
FROM build AS migrate
USER node
WORKDIR /app/backend
CMD ["npx", "prisma", "migrate", "deploy"]

# Runtime image (the default, last stage).
FROM build AS runtime
RUN npm prune --omit=dev -w backend
RUN mkdir -p /app/backups && chown -R node:node /app
USER node
WORKDIR /app/backend
EXPOSE 5000
HEALTHCHECK --interval=15s --timeout=5s --start-period=20s --retries=5 \
  CMD wget -qO- http://127.0.0.1:5000/api/v1/health || exit 1
CMD ["node", "src/server.js"]
