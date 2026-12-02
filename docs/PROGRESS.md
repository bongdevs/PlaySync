# PlaySync Progress

## Current status

Last updated: 2026-12-03

Milestones 0–14 and 16–20 are implemented locally. Milestone 15 (real payment gateway) is
deliberately scheduled last. Milestones 21–24 (production, beta, launch, third sport) have not
started. The full workspace check (format, lint, typecheck, test, build) and the PostgreSQL
integration suite pass on branch `stabilize/milestones-12-20`.

### Remaining roadmap (in order)

1. **Stabilize** — done: overlay snapshot compile fix, shared cricket rule mapping, grouped
   commits, documentation refresh.
2. **MVP gaps** — done: scorer "my matches" picker with assignment-scoped scoring, password-
   confirmed ownership transfer, signed one-click email unsubscribe, team-manager scope
   (own team details and rosters only), personal-data anonymization and file purge on
   organization deletion.
3. **QA** — done: Playwright browser journeys in `apps/e2e` (`pnpm qa:browser`), run in CI.
   Manual OBS Studio capture and assistive-technology checks remain launch gates.
4. **Deployment readiness** — done: one Dockerfile for all services, production compose with
   Caddy TLS, S3-compatible storage, authenticated SMTP, error reports to logs and a webhook,
   encrypted backups with a verified restore drill, image release workflow with approval-gated
   SSH deploy. See `docs/DEPLOYMENT.md`.
5. **Payment (Milestone 15)** — next: provider-neutral orders, verified idempotent webhook
   activation, refunds, then a real gateway adapter once credentials and pricing are decided.
6. **Beta and public launch** — real tournaments, OBS streams, legal and pricing pages. Work
   through the launch checklist in `docs/DEPLOYMENT.md` (it includes restoring the FREE plan
   match limit to 2).
7. **Third sport plugin** — prove the sport contract in `packages/sports-core`.

Open product decisions: package prices, validity start (purchase vs. first match start),
payment gateway, domain, and hosting provider.

## Milestone 11 — OBS browser source overlay system (detail)

Status: **Implemented and validated against local Docker PostgreSQL, Valkey, and Mailpit.
Browser layout and OBS Studio capture remain the manual completion gate.**

## Completed

- Sport-independent tournament create, edit, draft duplicate, publish, transition, and archive.
- Full tournament settings, global reserved-slug protection, venue selection, visibility, and
  real public pages.
- Tenant-scoped tournament member assignments with seeded role permissions.
- Logo/cover/PDF uploads through LocalStorageProvider, linked FileAsset metadata, and public
  delivery controls.
- Explicit lifecycle rules, sport lock after a match starts, completed-edit elevation, and
  archived immutability.
- Tenant-scoped teams, reusable players, tournament registrations, roster flags/locks, venues,
  officials, pagination/search, CSV preview/import/export, and a real participant dashboard.
- Public allowlist projections, tenant query scoping, audit logs, authorization/rules/schema
  tests, and forward Prisma migrations.
- Exact Windows, LAN, Docker, upload, public page, participant, and cross-tenant instructions.

## Automated validation state

| Check                            | Result                                            |
| -------------------------------- | ------------------------------------------------- |
| Participant API/typecheck/lint   | Passed                                            |
| Database schema tests            | Passed: 8 tests                                   |
| API route/rule tests             | Passed: 10 tests                                  |
| Prisma generation/package build  | Passed                                            |
| Full workspace pnpm check        | Passed                                            |
| PostgreSQL migration integration | Passed: migrations, seed, and 7 integration tests |
| Browser end to end               | Requires a connected browser and local services   |

## Milestone 7 completed

- Pure fixture engine with deterministic round robin, double round robin, knockout/byes,
  qualification, conflict detection, and manual preservation tests.
- Tenant-scoped match CRUD, generation, explicit regeneration confirmation, dependencies,
  official assignment, public fixture projection, and audit logging.
- Prisma migration adds fixture settings, generated/manual metadata, nullable bracket slots, and
  `MatchDependency`.

## Scope boundary

No scoring, realtime tournament updates, or billing purchase flow was added. Infrastructure stays
local and replaceable; no cloud service or domain is configured.

## Manual completion gate

Use the viewport and OBS Browser Source matrix in `docs/OBS_OVERLAYS.md`. Docker-backed migrations,
seed, API/Valkey health, authenticated overlay token lifecycle, sponsor storage, realtime
revocation, and database integration tests passed locally on 2026-07-29.

## Next milestone

Proceed to fixtures and match management only after the local database/browser gate passes.
**Milestone 8 — Cricket domain and scoring engine**

Status: **Implemented as a framework-independent domain package. Scorer UI and API persistence
integration remain deferred.**

Completed: configurable limited-overs state, immutable versioned events, idempotent commands,
rebuild/correction helpers, delivery extras, wickets, innings projections, and deterministic tests.
**Milestone 9 — Cricket scorer application**

Status: **Implemented for connected local scoring. Full offline synchronization is deferred.**

The scorer loads and appends real MatchEvent records, rebuilds projections with the cricket engine,
survives refresh through local match identifiers, supports guided extras/wickets, keyboard scoring,
pre-match progression, and server-confirmed synchronization status.
**Milestone 10 — Realtime match delivery and public live score**

Status: **Implemented locally. OBS graphics remain deferred.**

Scoring transactions now persist MatchEvent, MatchSnapshot, and OutboxEvent together. Socket.IO
rooms dispatch committed updates, public live pages subscribe with snapshot fallback, and protected
snapshot recovery remains tenant-scoped.

## Milestone 11 — OBS browser source overlay system

Status: **Implemented locally.**

Ten tokenized read-only overlay routes now provide transparent responsive broadcast graphics. The
API hashes random match-scoped tokens, supports rotation, enable/disable, optional expiry,
timing-only sessions, configuration, local sponsor uploads, snapshot recovery, restricted
WebSocket rooms, and immediate disconnection after token rotation or disable. The organizer studio
supports source selection, preview, URL copying, presentation controls, sponsor upload, preview
events, and OBS instructions. Animation sequences are deduplicated after reconnect. See
`docs/OBS_OVERLAYS.md` for the Windows/LAN setup and manual OBS matrix.

## Milestone 12 — Cricket standings, statistics, and tournament completion

Status: **Implemented and validated against local Docker PostgreSQL, Valkey, and Mailpit.**

Deterministic event-derived match results now feed persisted team standings and player statistics.
The system includes configurable points/ranking, legal-ball NRR, walkovers, qualification status,
leaderboards, public team/player history, player of the match, atomic admin rebuild, CSV export,
and server-derived tournament winner/runner-up. See `docs/CRICKET_STATISTICS.md` for the exact NRR
policy and Windows checklist. The authenticated runtime check confirmed strict rejection of
client-submitted totals, event-derived result confirmation, projection rebuild, CSV export,
tournament completion, and public standings/team/player reads.

## Milestone 13 — Football engine, scorer, and live display

Status: **Implemented and validated against the local Docker stack.**

Football now has an independent event engine, authoritative segmented clock, append-only
corrections, lineups, goals, cards, substitutions, extra time, shootouts, standings, goal
difference, scorers, clean sheets, and suspension projections. The real scorer PWA, public live
page, organizer football settings/table, and OBS scorebar/event/lineup/points/result graphics use
the same PostgreSQL-backed projection boundary. See `docs/FOOTBALL_ENGINE.md` for the clock policy,
Windows commands, LAN configuration, and manual test matrix.

Docker-backed validation covered PostgreSQL persistence, public and protected projections,
lineups, clock pause/resume, append-only correction and cancellation, second-yellow dismissal,
substitution, shootout completion, football standings/statistics, and the read-only OBS snapshot.
PostgreSQL, Valkey, and Mailpit health checks passed, as did the full workspace check and database
integration suite.

## Milestone 14 — Package, entitlement, and usage engine

Status: **Implemented and validated against the local Docker stack.**

Editable seeded plans and feature metadata now produce immutable per-tournament entitlement
snapshots. PostgreSQL advisory locking makes first-start credit consumption atomic with scoring,
projection, and outbox persistence. API guards enforce expiry, match/concurrency, team/member/
scorer capacities, overlays, branding, and CSV export. Upgrade previews, FakePaymentProvider
upgrades, extensions, expiry processing, usage UI, and append-only audit history are implemented.
See `docs/ENTITLEMENTS.md` for exact Windows setup and the manual test checklist.

Docker validation applied all ten migrations, confirmed the five seeded plans and fourteen
feature definitions, passed the real PostgreSQL final-credit concurrency race, and verified the
worker's `ACTIVE` to `EXPIRED` transition with one ledger entry and one system audit. The full
workspace check, database integration suite, local health routes, and protected API boundary
passed.

## Milestone 18 — Platform super admin and support operations

Status: **Implemented and validated against the local Docker stack.**

The protected `/admin` area now provides live platform metrics, safe paginated directories,
match and entitlement operations, purchase/payment/refund records, coupons, failed jobs, SMTP
delivery logs, realtime/storage/error summaries, support notes, audit history, feature flags and
announcements. Sensitive mutations require recent password re-authentication plus explicit
confirmation. Payment review has a separate permission, and ownership changes are deliberately
not exposed.

Support access is reason-required, limited to 5–120 minutes, visibly bannered, revocable and
audited without impersonation. Optional two-factor persistence and guard enforcement are in place
without exposing secret material. See `docs/PLATFORM_OPERATIONS.md` for Windows setup, LAN
configuration, admin promotion commands and the manual security checklist.

Docker validation applied all eleven migrations in order to a brand-new PostgreSQL database,
seeded platform flags, passed 8 database integration tests and 21 API tests, and confirmed HTTP
200 for web, scorer, overlay, API health and Mailpit. The unauthenticated admin API returned the
expected HTTP 401. The full workspace formatting, lint, typecheck, test and production build
pipeline passed. Visual browser verification remains pending because no browser was connected.

## Milestones 15-20 completion note

- **Milestone 15 payment gateway:** intentionally deferred. No external gateway credential is
  configured or required. The deterministic local fake adapter remains only for entitlement test
  setup and never contacts a payment service.
- **Milestone 16 offline scoring:** implemented with IndexedDB command persistence, ordered replay,
  one-writer leases, conflict rebase, cached recovery state, and explicit recovery export.
- **Milestone 17 sponsor and notifications:** sponsor rotation and preference-aware queued in-app/
  Mailpit email delivery are implemented with retries and delivery records.
- **Milestone 19 security and resilience:** content-signature upload validation, response security
  headers, tenant authorization tests, owner-only audited exports, recoverable asynchronous
  organization deletion, and checksum-verified local backup/restore tooling are implemented.
- **Milestone 20 QA:** CI now provisions PostgreSQL, Valkey, and Mailpit, then runs the full build,
  persisted end-to-end journey, load gate, and uploads QA evidence.

The localhost Windows load profile gates p95 score commands at 300 ms, realtime delivery at
750 ms, public API bursts at 600 ms, and rendered public pages at 800 ms. These thresholds include
40-way API and 12-way page concurrency and remain paired with a maximum 1% error rate.

All product-facing web registration, tournament, participant, scorer, public, and overlay copy is
English-only. Legacy locale/name columns remain in the database for migration compatibility but
new API writes accept only `en`.

## UI and feature-gap audit — 2026-08-07

The organizer UI now exposes the existing participant, venue, official, registration, roster,
CSV, fixture creation/generation/status/official-assignment, sponsor rotation, notification,
organization export, and recoverable deletion APIs. Product-facing Bengali
marketing/authentication copy was removed;
legacy Bengali database seed fields remain migration-compatible data and are not rendered.

The following product work is intentionally not implemented in this audit:

- real payment gateway checkout, callbacks, refunds, and production payment reconciliation;
- organization ownership transfer and the separately authorized platform ownership workflow;
- tokenized one-click email unsubscribe (authenticated dashboard preferences already work);
- queued asynchronous organization export and policy-aware personal-data anonymization/file and
  cache purge after deletion (the current worker archives the tenant and revokes access);
- application-level backup encryption and asset restore from `assets.zip`;
- production deployment/TLS/managed providers, beta/public launch validation, third-sport plugins,
  custom domains, external API credentials, push engagement, social cards, and sponsor analytics;
- the real-browser responsive/accessibility and OBS Studio capture matrix, which remains a manual
  acceptance gate.
