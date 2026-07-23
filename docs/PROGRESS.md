# PlaySync Progress

## Current milestone

**Milestone 7 — Tournament formats and fixture generation**

Status: **Implemented and workspace-validated. Live PostgreSQL and browser execution remain the
local manual completion gate.**

Last updated: 2026-07-23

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

| Check                            | Result                                          |
| -------------------------------- | ----------------------------------------------- |
| Participant API/typecheck/lint   | Passed                                          |
| Database schema tests            | Passed: 8 tests                                 |
| API route/rule tests             | Passed: 10 tests                                |
| Prisma generation/package build  | Passed                                          |
| Full workspace pnpm check        | Passed                                          |
| PostgreSQL migration integration | Requires Docker Desktop                         |
| Browser end to end               | Requires a connected browser and local services |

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

Follow the Milestone 6 section in README.md, run pnpm db:test:integration against Docker
PostgreSQL, then run pnpm check.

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
