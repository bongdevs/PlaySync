#!/bin/sh
# Encrypted PostgreSQL + uploads backups for the production compose stack.
#
#   backup.sh once   one backup now
#   backup.sh loop   one backup every BACKUP_INTERVAL_SECONDS (default: daily)
#
# Each run writes /backups/<UTC timestamp>/ with:
#   playsync.dump.enc   pg_dump custom format, AES-256-CBC (PBKDF2, 200k iterations)
#   uploads.tar.gz.enc  the local uploads volume, when mounted at /uploads and not empty
#   manifest.sha256     checksums of the encrypted files
# Bundles older than BACKUP_RETENTION_DAYS (default 14) are pruned.
#
# Required: PGHOST, PGUSER, PGPASSWORD, PGDATABASE, BACKUP_PASSPHRASE (32+ characters).
# Keep the passphrase outside this server (password manager); without it nothing restores.
set -eu

: "${PGHOST:?}" "${PGUSER:?}" "${PGPASSWORD:?}" "${PGDATABASE:?}" "${BACKUP_PASSPHRASE:?}"
BACKUP_ROOT="${BACKUP_ROOT:-/backups}"
UPLOADS_ROOT="${UPLOADS_ROOT:-/uploads}"
RETENTION_DAYS="${BACKUP_RETENTION_DAYS:-14}"
INTERVAL="${BACKUP_INTERVAL_SECONDS:-86400}"

if [ "${#BACKUP_PASSPHRASE}" -lt 32 ]; then
  echo '{"service":"playsync-backup","event":"refused","reason":"BACKUP_PASSPHRASE shorter than 32 characters"}' >&2
  exit 64
fi
command -v openssl >/dev/null 2>&1 || apk add --no-cache openssl >/dev/null

encrypt() {
  openssl enc -aes-256-cbc -salt -pbkdf2 -iter 200000 -pass env:BACKUP_PASSPHRASE -out "$1"
}

log() {
  printf '{"service":"playsync-backup","event":"%s","detail":"%s","at":"%s"}\n' \
    "$1" "$2" "$(date -u +%Y-%m-%dT%H:%M:%SZ)"
}

run_backup() {
  stamp="$(date -u +%Y%m%dT%H%M%SZ)"
  work="$BACKUP_ROOT/.partial-$stamp"
  mkdir -p "$work"
  chmod 700 "$work"

  pg_dump --format=custom --no-owner --no-acl | encrypt "$work/playsync.dump.enc"

  if [ -d "$UPLOADS_ROOT" ] && [ -n "$(ls -A "$UPLOADS_ROOT" 2>/dev/null)" ]; then
    tar -C "$UPLOADS_ROOT" -czf - . | encrypt "$work/uploads.tar.gz.enc"
  fi

  (cd "$work" && sha256sum ./*.enc > manifest.sha256)
  mv "$work" "$BACKUP_ROOT/$stamp"
  log created "$BACKUP_ROOT/$stamp"

  find "$BACKUP_ROOT" -mindepth 1 -maxdepth 1 -type d -name '20*' -mtime "+$RETENTION_DAYS" \
    -exec rm -r -- {} + 2>/dev/null || true
  find "$BACKUP_ROOT" -mindepth 1 -maxdepth 1 -type d -name '.partial-*' -mmin +720 \
    -exec rm -r -- {} + 2>/dev/null || true
}

case "${1:-once}" in
  once) run_backup ;;
  loop)
    while true; do
      if ! run_backup; then log failed "backup run failed"; fi
      sleep "$INTERVAL"
    done
    ;;
  *)
    echo "usage: backup.sh once|loop" >&2
    exit 64
    ;;
esac
