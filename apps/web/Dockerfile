# a11ymend web demo. Build from the repository root:
#   docker build -f apps/web/Dockerfile -t a11ymend-web .
# The Playwright image ships Chromium and its system libraries. Its tag must match
# the playwright version in pnpm-lock.yaml.

FROM mcr.microsoft.com/playwright:v1.65.2-noble AS build
ENV CI=1 NEXT_TELEMETRY_DISABLED=1
# Build tools, in case better-sqlite3 has no prebuilt binary for this Node version.
RUN apt-get update \
 && apt-get install -y --no-install-recommends python3 make g++ \
 && rm -rf /var/lib/apt/lists/*
RUN npm install -g pnpm@12.5.1
WORKDIR /app

# Install dependencies first, so this layer is cached when only sources change.
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY packages/core/package.json packages/core/
COPY packages/report/package.json packages/report/
COPY packages/cli/package.json packages/cli/
COPY apps/web/package.json apps/web/
RUN pnpm install --frozen-lockfile

COPY . .
RUN pnpm --filter @a11ymend/core build \
 && pnpm --filter @a11ymend/web build \
 && pnpm install --frozen-lockfile --prod --offline

FROM mcr.microsoft.com/playwright:v1.65.2-noble
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=8080 \
    HOSTNAME=0.0.0.0 \
    DATABASE_PATH=/data/a11ymend.db
WORKDIR /app
COPY --from=build /app /app
COPY apps/web/docker-entrypoint.sh /usr/local/bin/docker-entrypoint.sh
RUN chmod +x /usr/local/bin/docker-entrypoint.sh && mkdir -p /data && chown pwuser:pwuser /data
WORKDIR /app/apps/web
EXPOSE 8080
ENTRYPOINT ["docker-entrypoint.sh"]
CMD ["node", "node_modules/next/dist/bin/next", "start"]
