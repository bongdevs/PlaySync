# PlaySync Security

## 1. Security posture

This is an architecture and control plan, not a compliance certification. Milestone 1 exposes health pages only and contains no accounts or personal/tournament data. Security controls grow with the feature that introduces the risk.

## 2. Trust boundaries

- Public/LAN browser to Next.js apps.
- Browser/PWA/OBS to NestJS HTTP and future Socket.IO.
- API/worker to PostgreSQL and Valkey.
- API/worker to local filesystem, SMTP, and payment adapters.
- Platform operator to super-admin/support tools.
- CI to source and build outputs.

LAN mode exposes services to other devices on a trusted private network. It is not production security and should not be used on public Wi-Fi.

## 3. Current Milestone 4 controls

- Central Zod validation for ports, origins, URLs, providers, and infrastructure locations.
- Exact CORS allowlist with credentials; no wildcard.
- Separate future WebSocket origin allowlist.
- API liveness/readiness separation.
- Graceful client shutdown.
- Strict TypeScript and lint dependency boundaries.
- No secrets committed; `.env` is ignored.
- CI receives only non-secret local-shaped connection strings for client generation/build.
- Next.js `poweredByHeader` disabled.
- Passwords are hashed with Node's scrypt using a random per-password salt.
- Access tokens are short-lived signed JWTs in HTTP-only cookies; opaque refresh credentials are
  random, SHA-256 hashed at rest, and rotated into a replacement session.
- Cookie-authenticated unsafe methods require a matching double-submit CSRF cookie/header.
- Registration, login, verification, recovery, and refresh routes are rate limited.
- Reset responses do not disclose whether an email exists.
- Verification, reset, invitation, and refresh credentials expire and are stored hashed.
- Organization policies resolve permissions from a tenant-scoped active membership.
- Cross-tenant organization misses return `404`.
- Final-owner checks block removal or demotion of the only active owner.
- Important identity and membership transitions create audit rows; platform authentication audits
  deliberately have no organization, while tenant actions always include one.

## 4. Identity/session implementation

- Passwords use scrypt and must be at least 12 characters with upper/lowercase letters and a digit.
- Verification/reset/invitation tokens are random, single-use, expiring, and stored hashed.
- Refresh/session credentials rotate atomically; reuse of an already-rotated credential fails.
- Cookies are HTTP-only, same-site, path-scoped, and `Secure` in HTTPS environments.
- Unsafe cookie-authenticated requests receive CSRF protection.
- Auth responses and recovery timing avoid email enumeration.
- Rate limits cover login, registration, recovery, verification, and invitation.
- Final owner cannot be removed accidentally.

Local HTTP requires environment-aware cookie security. Production must never disable secure cookies to mimic localhost.

## 5. Tenant authorization

- Deny by default.
- Authenticate user, then authorize permission and assignment.
- Constrain every tenant query by `organizationId`.
- Never trust active organization, role, organization ID, price, score, or entitlement from the client.
- Include organization scope in caches, queues, WebSocket rooms, file keys, and logs.
- Test cross-tenant read/write/list/export/file/realtime attempts for every major resource.

## 6. Scoring/realtime controls

- Expected aggregate version and idempotency key on score commands.
- Server validates sport state and calculates totals.
- Socket handshake auth and periodic authorization/expiry handling.
- Server-created room membership.
- Connection/message rate and size limits.
- Public and overlay projections contain allowlisted fields only.
- Overlay tokens are high entropy, scoped, revocable, expirable, and redacted from logs/referrers where possible.

## 7. Input and file controls

All external input has size/type/range limits. Uploads use generated storage keys, never caller filesystem paths. A local provider must prevent traversal and symlink escape. Files require MIME plus content inspection, image dimension/pixel limits, safe filenames, authorization, and non-executable serving headers. Public/private asset access is explicit.

## 8. Application/web controls

- Content Security Policy appropriate to each app; overlay requirements are explicitly allowlisted.
- XSS-safe rendering and sanitization for rich content/embeds.
- CSRF and CORS are separate controls.
- Security headers, frame policy, referrer policy, and content sniffing prevention.
- Parameterized ORM queries; raw SQL is exceptional and reviewed.
- Consistent safe error envelope and request correlation.
- Structured logs redact credentials, cookies, tokens, payment references, private contacts, and offline recovery content.

## 9. Secrets and environments

Local `.env` contains development-only values. Production/staging secrets are external configuration, separately rotated, and never copied from local defaults. Startup validates presence and strength for production-sensitive values. CI uses minimum permissions and pinned/maintained actions.

## 10. Retention, export, and deletion

Before production launch, approve periods for:

- sessions/tokens;
- operational logs and IP/anti-abuse evidence;
- email delivery;
- files;
- audit events;
- match/tournament records;
- payment/tax records;
- backups.

Deletion requests are authenticated, audited, cancellable during a recovery window, and processed asynchronously. Eligible personal data is removed/anonymized across primary data, files, search/cache, and future backups according to policy. Financial/security records are retained only as legally/operationally required.

## 11. Backup and recovery target

Milestone 19 must document and prove encrypted PostgreSQL backup plus restore into a separate database, asset backup, secret recovery, RPO/RTO, restoration checks, and periodic drills. A backup is not considered valid until restored and verified.

## 12. Local manual checks

1. Confirm `HOST=127.0.0.1` binds locally by default.
2. Confirm malformed URLs/origins prevent startup.
3. Confirm `/health/live` stays `200` when dependencies are down while `/health` is `503`.
4. Confirm no `.env` or upload content appears in source control.
5. When LAN mode is enabled, permit Windows Firewall only on a trusted private profile.
6. Confirm POST without the CSRF header is rejected with `403`.
7. Confirm access/refresh cookies are HTTP-only and have no hardcoded domain.
8. Confirm password reset returns the same message for known and unknown emails.
9. Confirm cross-tenant member access returns `404`.
10. Confirm the last owner cannot be removed or demoted.

## 13. Tournament and file boundaries

- Protected tournament reads and writes require both organization membership and a permission.
- Cross-tenant tournament, venue, member, assignment, and file references resolve as `404`.
- Completed edits require `tournaments.manage_completed`; archived records are immutable.
- Public slugs reject reserved platform paths and are globally unique.
- Public tournament responses use an explicit projection; private and non-public lifecycle states
  do not resolve.
- Uploads have server-generated keys, MIME allowlists, file-signature verification, configurable byte limits, SHA-256
  checksums, safe download headers, and no user-controlled filesystem path.
- Public file delivery succeeds only while the asset is linked to an eligible public tournament.

Participant-specific controls include direct tenant filters on every query, soft deletion for
historical rosters and registrations, duplicate-jersey checks per tournament/team, roster-lock
enforcement, validated CSV size/content, and privacy flags for player contact/date-of-birth
fields. Public player projections must honor those flags before a future public roster endpoint
is enabled.

## 14. Export, deletion recovery, and local disaster recovery

- Organization exports are owner-only, permission-guarded, audited JSON bundles. Password hashes,
  session tokens, verification tokens, and overlay credentials are not included.
- Organization deletion is never immediate. An owner schedules deletion with a seven-day recovery
  window and may cancel during that window. The worker later archives the tenant, closes active
  memberships, revokes overlay access, and records a system audit while retaining audit/scoring
  history.
- Run `pnpm backup:local` to create a PostgreSQL custom-format dump, optional asset archive, and
  SHA-256 manifest under `storage/backups`.
- Restore only into an explicitly named separate database, for example:
  `pnpm restore:local -- -BackupDirectory storage/backups/<timestamp> -TargetDatabase
playsync_restore_test -ConfirmRestore`. The script refuses the primary `playsync` database,
  verifies the dump checksum, restores, and confirms application tables exist.
- Local development target: daily backup, RPO 24 hours, RTO 2 hours. Run a separate-database
  restore drill before a release and after schema or backup-script changes. Protect copied backup
  bundles with host disk encryption and do not commit them.
- Production: the `backup` service in `infrastructure/docker/docker-compose.production.yml`
  writes AES-256 encrypted database and uploads bundles with SHA-256 manifests, and
  `infrastructure/backup/restore.sh` restores them into a separate `playsync_*` database and
  checks tables and applied migrations. The passphrase lives outside the server. Runbook and
  drill schedule: `docs/DEPLOYMENT.md`, section 8.
- Production configuration refuses insecure cookies, weak or placeholder token secrets, and the
  fake payment provider unless it is explicitly allowed for a closed beta.
- Error reports carry route patterns only (no bodies, headers, cookies or query strings) and
  redact common secret patterns before they are logged or sent to the webhook.
