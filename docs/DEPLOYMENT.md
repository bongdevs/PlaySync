# Deployment

PlaySync deploys as five containers (api, worker, web, scorer, overlay) behind Caddy, with
PostgreSQL 16 and Valkey, on one Linux host with Docker. Everything is in
`infrastructure/docker/`. The same recipe serves staging: a second host (or a second checkout
with its own `.env.production` and domains) is a staging environment.

## 1. What you need

- A Linux server with Docker Engine and the Compose plugin. 2 vCPU and 4 GB RAM is the minimum;
  building images on the server needs more, so prefer building in CI (section 5).
- Four DNS names pointing at the server, for example `app.`, `score.`, `overlay.` and `api.`
  under one parent domain. They must share a parent domain so the `lax` session cookie works.
- An SMTP provider (Amazon SES, Postmark, Mailgun, Brevo or similar) with a verified sender
  domain (SPF, DKIM and DMARC records).
- For uploads, either the local `uploads` volume or an S3-compatible bucket (AWS S3,
  Cloudflare R2, Backblaze B2, DigitalOcean Spaces, MinIO). Use a private bucket: files are
  served through the API, which checks access.

## 2. Configure

```sh
git clone <repository> /opt/playsync && cd /opt/playsync
cp .env.production.example .env.production
chmod 600 .env.production
```

Replace every `CHANGE` value. Generate secrets with
`node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"`.

The API and worker refuse to start in production when:

- `COOKIE_SECURE` is not `true`;
- `AUTH_TOKEN_SECRET` is shorter than 48 characters or looks like a placeholder;
- `PAYMENT_PROVIDER=fake` without `ALLOW_FAKE_PAYMENTS=true` (allowed only for a closed beta in
  which no real money is taken);
- `STORAGE_DRIVER=s3` without `S3_BUCKET`, or with only one of the S3 or SMTP credential pair.

## 3. First deployment

```sh
compose="docker compose -f infrastructure/docker/docker-compose.production.yml --env-file .env.production"
$compose build                # or pull images published by CI, see section 5
$compose up -d postgres valkey
$compose run --rm migrate     # applies migrations and syncs system roles and permissions
$compose up -d
$compose ps                   # api should report "healthy"
```

Caddy obtains TLS certificates on first request; ports 80 and 443 must be reachable.

Then create the platform owner account through the normal sign-up page and grant platform
administration as described in `docs/PLATFORM_OPERATIONS.md`.

## 4. Releases

`infrastructure/docker/deploy.sh` takes a backup, pulls the new images, applies migrations,
restarts the services and waits for the API health check:

```sh
RELEASE=v2026.12.1 IMAGE_PREFIX=ghcr.io/<owner>/playsync ./infrastructure/docker/deploy.sh
```

Migrations must stay additive (add columns and tables, backfill, and remove old columns only in
a later release) so that a release can be rolled back by deploying the previous `RELEASE` again.
A migration that cannot be reversed this way needs a restore plan written before it ships.

## 5. Continuous delivery

`.github/workflows/release.yml` runs when a `v*` tag is pushed (or manually):

1. builds the five images and pushes them to `ghcr.io/<owner>/playsync-<app>:<tag>`;
2. deploys over SSH through the `production` GitHub environment.

Set up once in the GitHub repository settings:

- Variables: `API_PUBLIC_URL`, `WEB_PUBLIC_URL`, `SCORER_PUBLIC_URL`, `OVERLAY_PUBLIC_URL`. The
  Next.js images embed these at build time, so a staging environment needs its own images.
- Environment `production` with required reviewers, holding secrets `DEPLOY_HOST`,
  `DEPLOY_USER`, `DEPLOY_SSH_KEY` (a key used only for deploys), `DEPLOY_KNOWN_HOSTS`
  (`ssh-keyscan <host>` output, checked against the server) and optionally `DEPLOY_PATH`.
- On the server, sign in to GHCR once (`docker login ghcr.io`) with a token that can read
  packages, unless the packages are public.

Without the deploy secrets the workflow only publishes images.

## 6. Email

Set `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE` (`true` for port 465, `false` with STARTTLS on 587),
`SMTP_USER`, `SMTP_PASSWORD` and `SMTP_FROM`. Verification, password-reset and invitation email
is sent by the API; notification email by the worker. Every notification email carries a
one-click unsubscribe link and `List-Unsubscribe` headers.

## 7. Monitoring

- Every unexpected API error (5xx or non-HTTP), every failed worker run and every unhandled
  rejection is written to stderr as one JSON line with `"event":"error_report"`. Ship container
  logs to your log service, or read them with `$compose logs api worker`.
- Set `ERROR_REPORT_WEBHOOK_URL` to also receive each report as a JSON POST. The body has `text`
  and `content` fields, so Slack and Discord incoming webhooks work as they are. Reports carry
  the route pattern, never request bodies, headers or query strings, and common secrets in
  messages are redacted. At most 20 webhook posts are sent per minute per process.
- Point an uptime check at `https://api.<domain>/health` and the three web hosts.
- Failed background runs are also stored in `BackgroundJobFailure` for the operations console.

## 8. Backups

The `backup` service writes an encrypted bundle every `BACKUP_INTERVAL_SECONDS` (default daily)
into the `backups` volume and prunes bundles older than `BACKUP_RETENTION_DAYS` (default 14):

- `playsync.dump.enc`: `pg_dump` custom format, AES-256 with a PBKDF2-derived key;
- `uploads.tar.gz.enc`: the local uploads volume (skipped when empty; with S3 storage, enable
  bucket versioning and lifecycle rules instead);
- `manifest.sha256`: checksums of both.

`BACKUP_PASSPHRASE` must also be kept outside the server, in a password manager. Without it no
backup can be restored.

Copy the volume off the server every day, for example with `rclone sync` to a bucket in another
provider or region. A backup kept only on the same disk does not protect against losing the
server.

Targets: RPO 24 hours (shorten with a smaller interval), RTO 2 hours.

### Restoring

A backup counts only once it has been restored. Run a restore drill before launch, monthly, and
after any change to the schema or to the backup scripts:

```sh
$compose run --rm --entrypoint /bin/sh backup \
  /opt/playsync/restore.sh /backups/<timestamp> playsync_restore_drill /tmp/uploads-check
```

`restore.sh` verifies the checksums, restores into the separate database it is given, refuses
the live database, and checks that tables and applied migrations exist. To recover production
from a verified restore: stop api, worker, web, scorer and overlay; rename the databases
(`ALTER DATABASE playsync RENAME TO playsync_broken; ALTER DATABASE playsync_restore_drill
RENAME TO playsync;`); restore uploads into the `uploads` volume; start the services; and keep
`playsync_broken` until the incident is closed.

## 9. Launch checklist

- [ ] Restore the FREE plan match limit to the PRD value of 2. Migration
      `20260814174500_free_test_match_limit` raised it to 100 for testing.
- [ ] Decide package prices, when a package's validity starts (purchase or first match start),
      the payment gateway, the domain and the host.
- [ ] Replace `PAYMENT_PROVIDER=fake` with the real gateway adapter, or keep
      `ALLOW_FAKE_PAYMENTS=true` only for a closed beta that takes no money.
- [ ] Verify the sender domain (SPF, DKIM, DMARC) and send a test of every email template.
- [ ] Set `ERROR_REPORT_WEBHOOK_URL` and an uptime check, then trigger a test error.
- [ ] Complete a restore drill from an off-server copy of a backup.
- [ ] Run `pnpm qa:browser` against staging.
- [ ] Review `docs/SECURITY.md` and rotate every secret that was used in staging.
