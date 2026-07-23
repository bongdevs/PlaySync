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

## 3. Current Milestone 1 controls

- Central Zod validation for ports, origins, URLs, providers, and infrastructure locations.
- Exact CORS allowlist with credentials; no wildcard.
- Separate future WebSocket origin allowlist.
- API liveness/readiness separation.
- Graceful client shutdown.
- Strict TypeScript and lint dependency boundaries.
- No secrets committed; `.env` is ignored.
- CI receives only non-secret local-shaped connection strings for client generation/build.
- Next.js `poweredByHeader` disabled.
- No business or admin endpoint exists.

## 4. Identity/session target

- Passwords use a modern memory-hard hash with tuned parameters.
- Verification/reset/invitation tokens are random, single-use, expiring, and stored hashed.
- Refresh/session credentials rotate; replay revokes the affected family.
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
