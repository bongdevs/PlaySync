#!/bin/sh
# Rolls the production stack to RELEASE. Run on the server from the repository checkout:
#
#   RELEASE=v2026.12.0 IMAGE_PREFIX=ghcr.io/<owner>/playsync ./infrastructure/docker/deploy.sh
#
# Order: take a backup, pull images, apply migrations, restart services, wait for API health.
# Migrations are additive (expand/contract), so the previous release keeps working until the
# new containers replace it. To roll back, rerun with the previous RELEASE.
set -eu

: "${RELEASE:?Set RELEASE to the image tag to deploy}"
export RELEASE
export IMAGE_PREFIX="${IMAGE_PREFIX:-playsync}"
cd "$(dirname "$0")/../.."

compose() {
  docker compose -f infrastructure/docker/docker-compose.production.yml --env-file .env.production "$@"
}

if compose ps --status running --services 2>/dev/null | grep -qx postgres; then
  echo "Taking a pre-deploy backup..."
  compose run --rm --entrypoint /bin/sh backup /opt/playsync/backup.sh once
fi

compose pull api worker web scorer overlay
compose up -d postgres valkey
compose run --rm migrate
compose up -d --remove-orphans

echo "Waiting for the API to report healthy..."
attempt=0
until [ "$(docker inspect --format '{{.State.Health.Status}}' "$(compose ps -q api)")" = healthy ]; do
  attempt=$((attempt + 1))
  if [ "$attempt" -ge 40 ]; then
    echo "API did not become healthy; inspect with: docker compose ... logs api" >&2
    exit 1
  fi
  sleep 3
done
echo "Release $RELEASE is live."
