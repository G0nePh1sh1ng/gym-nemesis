# Railway builds from this file on its own. Any host that runs containers works the same
# way, as long as it runs exactly one copy with a lasting disk mounted at /data.
FROM node:24-slim AS build
WORKDIR /app
RUN corepack enable
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile
COPY . .
ENV BUILD_STANDALONE=1 NEXT_TELEMETRY_DISABLED=1
RUN pnpm build

FROM node:24-slim
WORKDIR /app
# The heap limit leaves room for the rest of the process inside 512 MB.
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    NODE_OPTIONS=--max-old-space-size=256 \
    HOSTNAME=0.0.0.0 \
    PORT=3000 \
    DATABASE_PATH=/data/nemesis.db
COPY --from=build /app/.next/standalone ./
COPY --from=build /app/.next/static ./.next/static
COPY --from=build /app/scripts/backup.mjs ./scripts/backup.mjs
# Runs as root, because Railway mounts volumes that only root can write to.
EXPOSE 3000
CMD ["node", "server.js"]
