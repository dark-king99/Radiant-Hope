# Radiant Hope Store — production image (used by Railway; works with any container host).
#
#   build:   install every dependency, generate the Prisma client, typecheck, compile the
#            server and bundle the storefront, then drop dev dependencies
#   runtime: Node 22 + production dependencies + build output, running as the "node" user
#
# At container start, docker-entrypoint.sh applies pending migrations and the create-only
# seed, then execs the server — the app never runs against an empty or stale schema.

FROM node:22-bookworm-slim AS base
# OpenSSL is required by Prisma's schema engine (used by `prisma migrate deploy`).
RUN apt-get update \
  && apt-get install -y --no-install-recommends openssl ca-certificates \
  && rm -rf /var/lib/apt/lists/*
WORKDIR /app

FROM base AS build
COPY package.json package-lock.json ./
RUN npm ci --include=dev
COPY . .
RUN npm run build && npm prune --omit=dev

FROM base AS runtime
ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=3001 \
    NPM_CONFIG_UPDATE_NOTIFIER=false
COPY --from=build --chown=node:node /app/package.json /app/package-lock.json ./
COPY --from=build --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/dist ./dist
COPY --from=build --chown=node:node /app/dist-server ./dist-server
COPY --from=build --chown=node:node /app/prisma ./prisma
COPY --from=build --chown=node:node /app/prisma.config.ts ./prisma.config.ts
COPY --chown=node:node docker-entrypoint.sh ./docker-entrypoint.sh
USER node
EXPOSE 3001
CMD ["sh", "docker-entrypoint.sh"]
