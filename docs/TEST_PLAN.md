# PlaySync Test Plan

## 1. Strategy

Use the lowest test level that proves a rule, then add integration/E2E coverage for boundaries. Tests must be deterministic, tenant-aware, and failure-path heavy. A skipped/failing critical test is reported, never reclassified as success.

## 2. Milestone 1 automated coverage

| Layer               | Current proof                                                                                                                  |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| Configuration unit  | Local defaults parse; invalid URL is rejected                                                                                  |
| Validation unit     | Health response schema accepts the intended contract                                                                           |
| API integration/E2E | Readiness returns `200` for mocked healthy probes, `503` when a dependency fails; liveness remains `200`                       |
| Worker unit         | Dependencies connect and disconnect exactly once despite repeated shutdown                                                     |
| Type/build          | All packages/apps typecheck; three Next routes prerender; Nest API and worker compile                                          |
| Boundary lint       | Strict/type-aware ESLint and sport/domain restricted imports                                                                   |
| HTTP smoke          | Three frontend `/health` pages, API liveness, and Swagger return `200`; dependency readiness is correctly `503` without Docker |

## 3. Commands

```powershell
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
```

With Docker installed:

```powershell
Copy-Item .env.example .env
docker compose up -d
docker compose ps
pnpm dev
Invoke-RestMethod http://localhost:4000/health
Invoke-WebRequest http://localhost:8025/readyz
```

Expected readiness is `status: ok` with both dependencies `up`.

## 4. Milestone 1 manual matrix

1. Open `3000`, `3001`, and `3002` plus each `/health`; confirm titles/URLs.
2. Resize desktop/mobile; confirm text remains readable and no horizontal overflow.
3. Inspect overlay in OBS Browser Source; confirm page background is transparent.
4. Open `/health/live`, `/health`, and `/docs`.
5. Stop PostgreSQL only; liveness stays `200`, readiness becomes `503/database down`.
6. Restart it and stop Valkey; readiness becomes `503/valkey down`.
7. Restore both; readiness returns `200`.
8. Send SMTP mail to `localhost:1025`; view it in Mailpit `8025`.
9. Press Ctrl+C during `pnpm dev`; confirm API/worker close without hanging.
10. Configure LAN IP/origins and open all three frontends/API from a second device on the trusted network.

## 5. Future critical suites

- Auth/session rotation, reset enumeration, invitations, final-owner invariant.
- Role/assignment matrix and exhaustive cross-tenant negative cases.
- Tournament/match lifecycle transition tables.
- Fixture formats, byes, conflicts, rescheduling locks.
- Cricket/football pure engine fixtures and replay determinism.
- Score transaction atomicity, idempotency, correction, concurrent version conflict.
- Outbox retries/deduplication and Socket.IO reconnect/gap recovery.
- Overlay token scope/rotation and animation deduplication.
- Package final-credit race, expiry during live match, upgrade/extension.
- Payment amount/currency/signature/idempotency/activation failure.
- Offline queue persistence, duplicate replay, conflict, lease expiry, recovery export.
- File traversal/content/size and authorization.
- Backup restoration and data deletion/export.

## 6. Performance objectives

Targets are baselined in Milestone 20 with representative hardware/data rather than asserted now. Measure p50/p95/p99 for score command commit, realtime delivery, public response, reconnect recovery, database connections/CPU, Valkey use, worker lag, and error rate. Local measurements are diagnostic and not production capacity claims.

## 7. Browser/device coverage target

- Current Chromium, Firefox, Safari/WebKit behavior for web/public flows.
- Android Chrome and iOS Safari for scorer PWA constraints.
- Keyboard and screen-reader checks.
- English copy and layout consistency.
- OBS Studio Browser Source on target Windows stream hardware.
- Online, throttled, intermittent, and offline/reconnect scenarios.

## 8. Milestone 2 coverage

Automated UI contract tests verify label/error associations, loading button state, current-page
navigation semantics, the minimal OBS shell, and named marketing navigation. The monorepo lint,
strict typecheck, unit tests, and production builds remain the automated release gate.

Manual shell verification:

1. Open `/design-system`; switch its theme and inspect all documented states.
2. Use keyboard only. Confirm focus remains visible, tabs respond to arrows, and dialogs close with
   Escape.
3. Check web routes at 320px, 768px, and 1280px widths without horizontal page overflow.
4. Check the scorer at mobile widths and activate every scoring preview control.
5. Check English copy for overflow, clipping, and inconsistent terminology.
6. Add overlay `/` to a 1920x1080 OBS Browser Source. Confirm transparent canvas around the graphic.
7. Repeat route checks using configured LAN URLs; no business route should rely on a localhost
   constant.

## 9. Milestone 3 database coverage

Always-run schema contract tests verify:

- all required Prisma entities exist;
- all tenant models require direct `organizationId`;
- the full append-oriented event field and unique-key contract;
- optimistic match version and JSON snapshot projection;
- absence of calculated score fields on `Match`;
- reviewed migration checks and partial indexes.

Docker-backed integration tests apply the real migration to the isolated `playsync_test` database,
run the idempotent seed, and verify:

- cricket/football seed records;
- complete tenant graph factories;
- event sequence, command, and idempotency uniqueness;
- atomic event/outbox insertion;
- assignment and numeric PostgreSQL check constraints.

Windows:

```powershell
Copy-Item .env.example .env -ErrorAction SilentlyContinue
docker compose up -d postgres
pnpm db:test:integration
```

CI runs the same command against a PostgreSQL 16 service. A skipped database integration run is
reported as an environment limitation, not a passing test.

## 10. Milestone 4 authentication and tenant coverage

Always-run API tests cover health plus a guarded allowed-member request and a cross-tenant request
that receives `404`. Strict typechecking covers auth, cookies, sessions, SMTP, organizations,
invitations, and frontend integrations.

The local Docker/browser gate covers registration and Mailpit verification, login/rotation,
forgot/reset non-enumeration, two-browser session revocation, organization creation/update/switch,
invitation accept/reject, role changes, member removal, final-owner protection, CSRF rejection,
wrong-email invitations, and copied cross-tenant IDs. Repeat through one consistent LAN IP/host
when testing from another device.

Database-backed API automation and browser automation must run when Docker and a browser runtime
are available; controller-level tests are not reported as substitutes for that gate.

## 11. Milestone 5 tournament coverage

Always-run tests verify the lifecycle transition matrix, reserved slug policy, public projection
allowlist, tenant permission guard behavior, Prisma tournament/assignment contract, lint,
typecheck, and production builds.

Docker-backed integration tests additionally verify global slug uniqueness across organizations,
seeded tournament permissions, and direct organization ownership of tournament assignments. The
manual browser matrix covers create/edit/duplicate, validation and failure states, uploads,
assignments, private/public behavior, lifecycle actions, completed elevation, archived
immutability, copied cross-tenant IDs, and the public response boundary. Exact Windows steps are
in `README.md`.

## 12. Milestone 6 participant coverage

Always-run tests cover participant permission metadata, schema generation, pagination/search DTOs,
CSV required-column validation, roster lock/duplicate-jersey rules, registration status values,
tenant-scoped service queries, and build/lint/typecheck. Docker integration adds migration checks
for participant columns, registration uniqueness, direct organization ownership, and roster
indexes. Manual browser coverage follows the Milestone 6 README steps.

## 13. Milestone 7 fixture coverage

Deterministic fixture-engine tests cover even/odd and double round robins, four-team and
non-power-of-two knockout brackets with byes, group qualification, manual-fixture preservation,
and team/venue/minimum-rest conflicts. API tests cover tenant-scoped fixture permissions,
duplicate/self-play rejection, explicit regeneration confirmation, and public allowlisted output.

## 14. Milestone 8 cricket coverage

Deterministic unit tests cover legal runs, boundaries, strike changes, wides and multiple wides,
no-ball batter/extras, byes, leg byes, bowled/caught wickets, innings limits, run rate, target
projection, idempotent commands, stale versions, and event-stream rebuilds. Additional cases for
run-out striker/non-striker, over-end rotation, tie resolution, correction, and super-over policy
are required before scorer integration.

## 15. Milestone 9 scorer coverage

Connected UI checks cover match loading, refresh recovery, pre-match progression, run buttons,
guided extras/wicket dialogs, duplicate-submit disabling, keyboard shortcuts, server errors, and
synchronized event count. API checks cover tenant scoping, idempotent retries, and stale version
rejection. Offline queueing is intentionally deferred.

## 16. Milestone 10 realtime coverage

Test event/outbox atomicity, duplicate command retries, stale versions, public/private room
authorization, join snapshots, reconnect snapshot recovery, outbox replay after restart, and the
15-second REST fallback. Load checks should verify one dispatcher serves many viewers without
linear database polling.

## 17. Milestone 11 OBS overlay coverage

Always-run tests cover the ten-route allowlist, bounded presentation configuration, animation
event/sequence deduplication, hashed token schema, minimal session data, and immediate active
socket disconnection on rotation or disable. Typecheck/build verify the organizer studio, public
snapshot projection, token-authenticated Socket.IO subscription, and every dynamic overlay route.

The Docker/browser/OBS gate follows [OBS_OVERLAYS.md](./OBS_OVERLAYS.md). It covers token issue,
copy, rotation, enable/disable, expiry, local sponsor upload, all supported canvas dimensions,
realtime scoring, reconnect snapshot recovery, animation replay prevention, and safe error display.
