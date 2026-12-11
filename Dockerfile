# Production image for PTM (built by Coolify, or `docker build -t ptm .`).
# Needed at run time: DATABASE_URL, BETTER_AUTH_URL (https), BETTER_AUTH_SECRET (see docker-entrypoint.sh).

FROM node:24-slim AS base
ENV NEXT_TELEMETRY_DISABLED=1

# 1. Install dependencies and build the app.
FROM base AS build
WORKDIR /app
RUN corepack enable
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile
COPY . .
# The build never connects to the database; these placeholders only satisfy the start-up checks of imported modules.
ENV DATABASE_URL=postgres://build:build@localhost:5432/build \
    BETTER_AUTH_SECRET=build-time-placeholder-secret-not-used-at-runtime \
    BETTER_AUTH_URL=http://localhost:3000
RUN pnpm build

# 2. The small set of packages the migration script needs, installed with plain npm at the versions we use.
FROM base AS migrate
WORKDIR /migrate
COPY package.json /tmp/package.json
RUN npm init -y > /dev/null \
 && npm install --omit=dev --no-audit --no-fund \
      "drizzle-orm@$(node -p "require('/tmp/package.json').dependencies['drizzle-orm']")" \
      "pg@$(node -p "require('/tmp/package.json').dependencies['pg']")"
COPY scripts/migrate.mjs ./migrate.mjs
COPY scripts/purge.mjs ./purge.mjs
COPY scripts/reset-two-factor.mjs ./reset-two-factor.mjs
COPY src/server/db/migrations ./migrations

# 3. What actually runs.
FROM base AS run
ENV NODE_ENV=production PORT=3000 HOSTNAME=0.0.0.0
WORKDIR /app
RUN groupadd --system --gid 1001 ptm && useradd --system --uid 1001 --gid ptm ptm
COPY --from=build --chown=ptm:ptm /app/.next/standalone ./
COPY --from=build --chown=ptm:ptm /app/.next/static ./.next/static
COPY --from=build --chown=ptm:ptm /app/public ./public
COPY --from=migrate --chown=ptm:ptm /migrate /migrate
COPY --chown=ptm:ptm scripts/docker-entrypoint.sh /app/docker-entrypoint.sh
USER ptm
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=40s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3000/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["/app/docker-entrypoint.sh"]
