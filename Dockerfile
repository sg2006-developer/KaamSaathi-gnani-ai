# syntax=docker/dockerfile:1
# Stage 1: run lint + tests so a broken build never ships.
FROM node:24-alpine AS test
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts
COPY . .
RUN npm run lint && npm test

# Stage 2: runtime. The app has no production npm dependencies
# (HTTP server and SQLite both come from Node's standard library).
FROM node:24-alpine AS runtime
ENV NODE_ENV=production PORT=3000 HOST=0.0.0.0 DB_PATH=/app/data/kaamsaathi.db
WORKDIR /app
COPY --from=test /app/package.json ./
COPY --from=test /app/src ./src
COPY --from=test /app/public ./public
RUN mkdir -p /app/data && chown node:node /app/data
USER node
EXPOSE 3000
VOLUME ["/app/data"]
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3000/healthz || exit 1
CMD ["node", "src/server.js"]
