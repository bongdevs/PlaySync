#!/bin/sh
# Verifies and restores one encrypted backup bundle into a SEPARATE database, never the live one.
#
#   restore.sh <bundle directory> <target database> [uploads target directory]
#
# The target database must be named playsync_<something> and must not equal PGDATABASE. After a
# successful drill, promote it deliberately (see docs/DEPLOYMENT.md, "Restoring").
# Required: PGHOST, PGUSER, PGPASSWORD, PGDATABASE, BACKUP_PASSPHRASE.
set -eu

bundle="${1:?usage: restore.sh <bundle directory> <target database> [uploads target]}"
target="${2:?usage: restore.sh <bundle directory> <target database> [uploads target]}"
uploads_target="${3:-}"
: "${PGHOST:?}" "${PGUSER:?}" "${PGPASSWORD:?}" "${PGDATABASE:?}" "${BACKUP_PASSPHRASE:?}"

case "$target" in
  playsync_*) ;;
  *)
    echo "Target database must be named playsync_<name>." >&2
    exit 64
    ;;
esac
if [ "$target" = "$PGDATABASE" ]; then
  echo "Refusing to restore over the live database $PGDATABASE." >&2
  exit 64
fi
if printf '%s' "$target" | grep -q '[^a-z0-9_]'; then
  echo "Target database name may only contain a-z, 0-9 and _." >&2
  exit 64
fi
command -v openssl >/dev/null 2>&1 || apk add --no-cache openssl >/dev/null

decrypt() {
  openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 -pass env:BACKUP_PASSPHRASE -in "$1"
}

(cd "$bundle" && sha256sum -c manifest.sha256)

dropdb --if-exists "$target"
createdb "$target"
decrypt "$bundle/playsync.dump.enc" | pg_restore --no-owner --no-acl --dbname="$target"

tables="$(psql -d "$target" -Atc "select count(*) from information_schema.tables where table_schema = 'public'")"
migrations="$(psql -d "$target" -Atc "select count(*) from _prisma_migrations where finished_at is not null")"
if [ "$tables" -lt 1 ] || [ "$migrations" -lt 1 ]; then
  echo "Restore verification failed: $tables tables, $migrations applied migrations." >&2
  exit 1
fi
echo "Database restored into $target: $tables tables, $migrations applied migrations."

if [ -n "$uploads_target" ] && [ -f "$bundle/uploads.tar.gz.enc" ]; then
  mkdir -p "$uploads_target"
  decrypt "$bundle/uploads.tar.gz.enc" | tar -C "$uploads_target" -xzf -
  echo "Uploads restored into $uploads_target ($(find "$uploads_target" -type f | wc -l) files)."
fi
