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
- Bangla/English layout.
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
5. Check Bangla glyphs for clipping or inappropriate line height.
6. Add overlay `/` to a 1920x1080 OBS Browser Source. Confirm transparent canvas around the graphic.
7. Repeat route checks using configured LAN URLs; no business route should rely on a localhost
   constant.
