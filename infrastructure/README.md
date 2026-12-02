# Infrastructure

## Local development

The root `docker-compose.yml` runs PostgreSQL, Valkey and Mailpit. The apps run on the host with
`pnpm dev`.

## Production

- `docker/Dockerfile` builds any service image: `--build-arg APP=api|worker|web|scorer|overlay`.
- `docker/docker-compose.production.yml` runs the whole stack on one host: PostgreSQL, Valkey,
  the five services, Caddy (automatic TLS) and an encrypted backup job.
- `docker/deploy.sh` rolls the stack to a release: backup, pull, migrate, restart, health check.
- `backup/backup.sh` and `backup/restore.sh` take encrypted backups and restore them into a
  separate database for verification.

Configuration is provider-neutral:

- PostgreSQL through `DATABASE_URL`
- Valkey through the Redis-compatible `VALKEY_URL`
- email through any SMTP server (`SMTP_*`, with optional `SMTP_USER`/`SMTP_PASSWORD`)
- uploads on local disk or any S3-compatible bucket (`STORAGE_DRIVER`, `S3_*`)
- error reports to logs and an optional webhook (`ERROR_REPORT_WEBHOOK_URL`)

The full runbook, including CD, monitoring, restores and the launch checklist, is in
`docs/DEPLOYMENT.md`.
