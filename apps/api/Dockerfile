# syntax=docker/dockerfile:1.7
# API image. Build from the repository root:  docker build -f apps/api/Dockerfile .
# (compose.yaml does this: `pnpm stack:up`)

FROM node:22-bookworm-slim AS build
RUN npm install -g pnpm@12.21.0
WORKDIR /repo
# 1. dependencies (cached until a manifest or the lockfile changes)
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY packages/diagram-model/package.json packages/diagram-model/
COPY packages/diagram-engine/package.json packages/diagram-engine/
COPY packages/diagram-import/package.json packages/diagram-import/
RUN pnpm install --frozen-lockfile
# 2. build the bundle, then copy the API with production dependencies only (~60 MB)
COPY . .
ENV NX_DAEMON=false NX_NO_CLOUD=true
RUN pnpm nx build api --configuration=production --skip-nx-cache
RUN pnpm --filter @adp/api deploy --prod --legacy /out

FROM node:22-bookworm-slim
# MIGRATE_ON_START: apply pending SQL migrations before serving (safe to repeat)
ENV NODE_ENV=production MIGRATE_ON_START=true MIGRATIONS_DIR=/app/drizzle API_PORT=3333
WORKDIR /app
COPY --from=build /out/node_modules ./node_modules
COPY --from=build /out/package.json ./package.json
COPY --from=build /repo/apps/api/dist ./dist
COPY --from=build /repo/apps/api/drizzle ./drizzle
USER node
EXPOSE 3333
HEALTHCHECK --interval=10s --timeout=3s --start-period=20s --retries=5 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:3333/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]
CMD ["node", "dist/main.js"]
