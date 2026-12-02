# syntax=docker/dockerfile:1.7
#
# One image recipe for every PlaySync service. Pick the service with --build-arg APP:
#   docker build -f infrastructure/docker/Dockerfile --build-arg APP=api -t playsync-api .
# APP is one of: api, worker, web, scorer, overlay.
#
# The Next.js apps embed their public URLs and the API origin of their Content Security Policy
# at build time, so web/scorer/overlay images are built per environment with the *_PUBLIC_URL
# build arguments below.

ARG NODE_VERSION=22
ARG PNPM_VERSION=10.34.4

FROM node:${NODE_VERSION}-bookworm-slim AS base
RUN apt-get update \
  && apt-get install -y --no-install-recommends openssl ca-certificates tini \
  && rm -rf /var/lib/apt/lists/*
ENV PNPM_HOME=/pnpm \
    PATH=/pnpm:$PATH \
    NEXT_TELEMETRY_DISABLED=1 \
    TURBO_TELEMETRY_DISABLED=1
ARG PNPM_VERSION
RUN npm install -g pnpm@${PNPM_VERSION} && npm cache clean --force
WORKDIR /app

FROM base AS build
ARG APP
ARG API_PUBLIC_URL=http://localhost:4000
ARG WEB_PUBLIC_URL=http://localhost:3000
ARG SCORER_PUBLIC_URL=http://localhost:3001
ARG OVERLAY_PUBLIC_URL=http://localhost:3002
RUN test -n "$APP" || (echo "Set --build-arg APP=api|worker|web|scorer|overlay" && exit 1)
COPY . .
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store \
    pnpm install --frozen-lockfile
ENV API_PUBLIC_URL=$API_PUBLIC_URL \
    WEB_PUBLIC_URL=$WEB_PUBLIC_URL \
    SCORER_PUBLIC_URL=$SCORER_PUBLIC_URL \
    OVERLAY_PUBLIC_URL=$OVERLAY_PUBLIC_URL \
    NEXT_PUBLIC_API_URL=$API_PUBLIC_URL
RUN pnpm turbo run build --filter=@playsync/${APP}

FROM base AS runtime
ARG APP
ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    WORKSPACE_ROOT=/app \
    LOCAL_STORAGE_ROOT=/app/storage/uploads \
    PLAYSYNC_APP=${APP}
COPY --from=build --chown=node:node /app /app
COPY --chmod=755 infrastructure/docker/start.sh /usr/local/bin/playsync-start
RUN mkdir -p /app/storage/uploads && chown -R node:node /app/storage
USER node
WORKDIR /app/apps/${APP}
ENTRYPOINT ["/usr/bin/tini", "--", "playsync-start"]
