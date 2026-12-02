#!/bin/sh
# Starts the service this image was built for. `playsync-start migrate` applies database
# migrations (and re-syncs system roles) instead, as a one-off release step.
set -eu

case "${1:-serve}" in
  migrate)
    cd /app
    pnpm db:migrate:deploy
    exec pnpm db:seed
    ;;
  serve) ;;
  *) exec "$@" ;;
esac

case "$PLAYSYNC_APP" in
  api | worker) exec node dist/main.js ;;
  web | scorer | overlay) exec node ../../packages/config/dist/next-cli.js "$PLAYSYNC_APP" start ;;
  *)
    echo "Unknown PLAYSYNC_APP: $PLAYSYNC_APP" >&2
    exit 64
    ;;
esac
