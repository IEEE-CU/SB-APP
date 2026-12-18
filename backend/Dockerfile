# syntax=docker/dockerfile:1
FROM node:22-alpine
ENV NODE_ENV=production
# Backups and restores read/write /app/backups (mounted from ./backups by compose).
WORKDIR /app/backend
COPY backend/package.json backend/package-lock.json ./
RUN npm ci --omit=dev
COPY backend/ ./
RUN mkdir -p /app/backups && chown -R node:node /app
USER node
EXPOSE 5000
HEALTHCHECK --interval=15s --timeout=5s --start-period=20s --retries=5 \
  CMD wget -qO- http://127.0.0.1:5000/api/v1/health || exit 1
CMD ["node", "src/server.js"]
