# syntax=docker/dockerfile:1
# Build from the repo root:  docker build -f backend/Dockerfile .
FROM node:22-alpine
ENV NODE_ENV=production
WORKDIR /app
# Workspace manifests first so the dependency layer is cached.
COPY package.json package-lock.json ./
COPY backend/package.json backend/
COPY frontend/package.json frontend/
RUN npm ci -w backend --omit=dev --ignore-scripts
COPY backend/ backend/
RUN mkdir -p /app/backups && chown -R node:node /app
USER node
WORKDIR /app/backend
EXPOSE 5000
HEALTHCHECK --interval=15s --timeout=5s --start-period=20s --retries=5 \
  CMD wget -qO- http://127.0.0.1:5000/api/v1/health || exit 1
CMD ["node", "src/server.js"]
