# PlaySync Architecture Decision Records

## ADR-001: pnpm workspace with Turborepo

- **Status:** Accepted
- **Date:** 2026-07-23
- **Context:** Five applications and shared domain/infrastructure packages need consistent scripts and dependency ordering.
- **Decision:** Use pnpm workspaces with cataloged versions and Turborepo tasks.
- **Consequences:** One root command runs/builds/checks the workspace. Package boundaries are explicit; tooling configuration requires care around outputs and persistent tasks.

## ADR-002: Separate web, scorer, overlay, API, and worker applications

- **Status:** Accepted
- **Date:** 2026-07-23
- **Context:** Organizer/public UI, offline scorer, OBS graphics, HTTP/realtime service, and background execution have different runtime and security profiles.
- **Decision:** Keep them as five deployable workspace apps.
- **Consequences:** Independent ports/builds and least-privilege delivery are possible. Shared behavior must live in packages instead of app-to-app imports.

## ADR-003: Central validated configuration

- **Status:** Accepted
- **Date:** 2026-07-23
- **Context:** Localhost/LAN and future production origins/providers differ, and hardcoded URLs create security/portability defects.
- **Decision:** Only `@playsync/config` reads environment values and exposes frozen typed configuration after Zod validation.
- **Consequences:** Invalid startup configuration fails early. Client-visible values must be passed deliberately; packages/apps do not read `process.env` directly.

## ADR-004: Local-first provider architecture

- **Status:** Accepted
- **Date:** 2026-07-23
- **Context:** The milestone must be fully testable without cloud spend while remaining production-portable.
- **Decision:** PostgreSQL, Valkey, and Mailpit run locally; future file/email/payment features use provider ports with local filesystem, SMTP, and fake-payment adapters first.
- **Consequences:** No domain code depends on Vercel, Railway, AWS/R2, Redis Cloud, Sentry, Resend, or a real gateway. Production adapters remain future work.

## ADR-005: PostgreSQL is authoritative; Valkey is coordination infrastructure

- **Status:** Accepted
- **Date:** 2026-07-23
- **Context:** Live distribution must be fast without risking accepted score loss.
- **Decision:** Durable state/events/outbox commit to PostgreSQL. Valkey supports queues, leases, caching, rate limiting, and Socket.IO fan-out.
- **Consequences:** Valkey loss degrades delivery/coordination but does not change sporting truth. Recovery rehydrates from PostgreSQL.

## ADR-006: Append-oriented scoring events with rebuildable snapshots

- **Status:** Accepted; persistence contract implemented
- **Date:** 2026-07-23
- **Context:** Live score corrections, audit, offline retry, and sport evolution require traceable deterministic state.
- **Decision:** Validate commands into ordered versioned events; snapshots/projections are rebuildable accelerators.
- **Consequences:** Engines must be deterministic and versioned. Corrections append meaning rather than silently rewriting history.

## ADR-007: Independent sport modules

- **Status:** Accepted
- **Date:** 2026-07-23
- **Context:** Cricket and football differ substantially and more sports must not force core redesign.
- **Decision:** Sport packages depend on a sport-neutral contract and cannot import UI/framework/database or one another.
- **Consequences:** Some shared-looking behavior may remain duplicated when it is actually sport-specific. A future sport passes a conformance suite.

## ADR-008: REST commands plus Socket.IO projections

- **Status:** Accepted (target)
- **Date:** 2026-07-23
- **Context:** Mutations need durable acknowledgements; viewers/OBS need push updates.
- **Decision:** Critical commands use REST with version/idempotency. Socket.IO distributes committed projections and ephemeral presentation events.
- **Consequences:** Reconnect uses snapshot/version recovery. A socket delivery is not command durability.

## ADR-009: Controlled offline scoring with one primary writer

- **Status:** Accepted (target)
- **Date:** 2026-07-23
- **Context:** Scorers may lose connectivity, but unrestricted multi-writer merging is unsafe.
- **Decision:** Queue ordered commands in IndexedDB under a primary scorer lease; stop on unexpected version conflict and preserve recovery data.
- **Consequences:** Offline continuity is safe but deliberately constrained. Multi-scorer CRDT-style merging is deferred.

## ADR-010: Separate liveness and readiness

- **Status:** Accepted and implemented
- **Date:** 2026-07-23
- **Context:** Process health and ability to serve dependency-backed traffic are different.
- **Decision:** `/health/live` checks process only; `/health` probes PostgreSQL and Valkey and returns `503` when degraded.
- **Consequences:** Supervisors can distinguish restart need from dependency outage. Diagnostics must be sanitized before public production exposure.

## ADR-011: Node 20-compatible stable testing toolchain

- **Status:** Accepted
- **Date:** 2026-07-23
- **Context:** Vitest 4 pulled a native Rolldown optional binding unavailable in the Windows environment.
- **Decision:** Pin Vitest 3.2.4 and require Node 20.9+ (Node 22 LTS recommended).
- **Consequences:** Windows local tests are reproducible; upgrades require an explicit compatibility validation rather than unreviewed latest-major adoption.

## ADR-012: Prisma 6 for the current Node baseline

- **Status:** Accepted for foundation
- **Date:** 2026-07-23
- **Context:** Prisma 7 introduces a new major configuration/runtime baseline while the project is establishing its schema and supports Node 20.
- **Decision:** Pin Prisma/client 6.19.1 for Milestone 1 and review the major upgrade before Milestone 3 migrations.
- **Consequences:** Client generation is stable now. The version decision must be revisited before a durable production schema makes migration cost higher.

Milestone 3 review retained Prisma 6.19.1 to avoid changing the tested Node/toolchain baseline while
introducing the first migration. A Prisma 7 upgrade remains a separately tested future decision.

## ADR-013: No real payment or cloud provider in the local milestone

- **Status:** Accepted
- **Date:** 2026-07-23
- **Context:** Local development must be cost-free and end-to-end testable.
- **Decision:** Validate only `PAYMENT_PROVIDER=fake`; defer real gateway and deployment adapters.
- **Consequences:** No payment claim can be made in Milestone 1. A later real provider must pass verification/idempotency tests without changing entitlement rules.

## ADR-014: Universal Court is the PlaySync product palette

- **Status:** Accepted and implemented
- **Date:** 2026-07-23
- **Context:** The supplied comparison template contains three candidate directions and explicitly identifies Universal Court as the scalable multi-sport direction.
- **Decision:** Adopt Universal Court. Use vivid teal `#0EA5A5` for identity and the darker `#0A8484` for normal-size white-text actions; retain violet and coral to keep the system recognizably multi-sport.
- **Consequences:** All application surfaces share one semantic token set. Status colors remain reserved for meaning, and future branding changes occur through tokens rather than component rewrites.

## ADR-015: Native-first accessible primitives

- **Status:** Accepted and implemented
- **Date:** 2026-07-23
- **Context:** The foundation needs reliable keyboard behavior without adding a second styling/runtime abstraction.
- **Decision:** Build shared React components on native form controls, `dialog`, semantic tables, landmarks, and ARIA patterns. Keep product-specific styling in `packages/ui`.
- **Consequences:** Mobile inputs and dialog focus behavior inherit browser semantics. The browser support matrix must verify native dialog behavior, and custom interaction changes require accessibility regression tests.

## ADR-016: In-application component laboratory instead of Storybook

- **Status:** Accepted for Milestone 2
- **Date:** 2026-07-23
- **Context:** Storybook would add another compiler and dependency surface while PlaySync already has a Next.js application that consumes the workspace package.
- **Decision:** Use `/design-system` as the component preview environment. It renders real package exports and documents light, dark, loading, empty, error, and disabled states.
- **Consequences:** Preview behavior matches the web runtime and remains available from the single root development command. Isolated visual-regression tooling can be added later if the component/test volume justifies it.

## ADR-017: UUID identity and direct tenant ownership

- **Status:** Accepted and implemented
- **Date:** 2026-07-23
- **Context:** Public identifiers must resist enumeration and tenant-safe queries must not depend on multi-hop inference.
- **Decision:** Use PostgreSQL UUID primary keys and require direct `organizationId` on every tenant-owned record. Global identity/catalog records remain unscoped by design.
- **Consequences:** Repository methods can require tenant scope and common queries are indexable. UUID locality is less compact than sequential keys but avoids exposing creation volume/order.

## ADR-018: Soft deletion with restrictive historical foreign keys

- **Status:** Accepted and implemented
- **Date:** 2026-07-23
- **Context:** Sporting history, audit evidence, and future billing usage must survive ordinary record removal.
- **Decision:** Add `deletedAt` to recoverable mutable records; never soft-delete immutable events/audits/outbox history; use restrictive foreign keys for historical aggregates.
- **Consequences:** Application queries must explicitly exclude deleted rows where appropriate. Purge/anonymization requires a policy-aware workflow rather than broad cascades.

## ADR-019: PostgreSQL transactional outbox

- **Status:** Accepted and implemented at schema level
- **Date:** 2026-07-23
- **Context:** Realtime and background delivery must not race or outlive the database transaction that accepted a change.
- **Decision:** Persist `OutboxEvent` beside domain changes with claim, retry, publication, and dead-letter state. PostgreSQL is delivery truth; Valkey is a downstream transport/coordination layer.
- **Consequences:** Future workers must claim with safe concurrent locking and publish idempotently. Milestone 3 tests the storage contract but does not implement a publisher.

## ADR-020: Cookie session with rotating opaque refresh credentials

- **Status:** Accepted and implemented
- **Date:** 2026-07-23
- **Decision:** Use a short-lived signed access JWT in an HTTP-only cookie and an opaque refresh
  credential whose SHA-256 digest is stored in `UserSession`. Each refresh creates a replacement
  session and revokes the prior row atomically. Unsafe cookie requests require double-submit CSRF.
- **Consequences:** Browsers do not expose credentials to JavaScript and device revocation is
  immediate. Production must enable secure cookies and use a newly generated secret.

## ADR-021: Seeded global roles with tenant membership assignments

- **Status:** Accepted and implemented
- **Date:** 2026-07-23
- **Decision:** Seed the seven initial roles and granular permissions globally. Authorization
  resolves permission joins through a membership query constrained by user and organization.
  Active-organization cookie state is navigation context only, never authority.
- **Consequences:** Tenant-defined roles can be added later without changing membership storage.
  Cross-tenant misses return `404`, and organization services enforce the final-owner invariant.

## ADR-022: Protocol-based local infrastructure adapters

- **Status:** Accepted and implemented
- **Date:** 2026-07-23
- **Decision:** Use `MailProvider` with standard SMTP/Mailpit, `StorageProvider` with
  `LocalStorageProvider`, and `PaymentProvider` with `FakePaymentProvider`.
- **Consequences:** Local development stays free and production adapters can replace
  infrastructure implementations without changing domain services.

## ADR-023: Global public tournament slugs and explicit projections

- **Status:** Accepted and implemented
- **Date:** 2026-07-23
- **Decision:** Tournament slugs are globally unique and reject reserved platform words. Public
  reads are constructed from an explicit approved-field projection rather than serializing a
  tenant model.
- **Consequences:** Public URLs are stable without organization prefixes, and adding an internal
  database field cannot accidentally expose it. Global uniqueness slightly reduces naming
  availability.

## ADR-024: Typed tournament core with bounded display extensions

- **Status:** Accepted and implemented
- **Date:** 2026-07-23
- **Decision:** Lifecycle, visibility, language, ownership, dates, contacts, files, venues, and
  assignments remain typed relational fields. Sponsor rows and public website preferences use
  validated JSON extension fields. Tournament services stay independent of sport engines.
- **Consequences:** Core constraints remain queryable and enforceable while display-only settings
  can evolve. JSON schemas must remain validated and versioned as their scope expands.

## ADR-025: Reusable participant records with tournament-scoped joins

- **Status:** Accepted and implemented
- **Date:** 2026-07-23
- **Decision:** Teams and players belong to an organization and can be reused. Registration and
  roster state belongs to a tournament-specific join, with explicit lock and approval fields.
- **Consequences:** A player profile is not duplicated for every tournament, while historical
  tournament membership remains recoverable and tenant-scoped.

## ADR-026: Validated CSV import before writes

- **Status:** Accepted and implemented
- **Date:** 2026-07-23
- **Decision:** Team/player imports require a preview validation pass before row creation. Exports
  use an allowlisted field set and never include private player fields by default.
- **Consequences:** Operators receive actionable row errors and imports avoid silent partial
  corruption. Large imports remain bounded by the validated request size and can move to a worker.

## ADR-027: Pure fixture generation package

- **Status:** Accepted and implemented
- **Date:** 2026-07-23
- **Decision:** Pairing and conflict rules live in `packages/fixture-engine` with no Prisma, UI,
  or infrastructure imports.
- **Consequences:** Generation is deterministic and unit-testable; sport-specific modules can
  later implement the same contract.

## ADR-028: Explicit regeneration confirmation and manual preservation

- **Status:** Accepted and implemented
- **Date:** 2026-07-23
- **Decision:** Regeneration requires an explicit confirmation flag and only soft-deletes
  generated, non-manually-edited matches.
- **Consequences:** Operators cannot accidentally destroy schedule changes and history remains
  recoverable.

## ADR-029: Cricket as an event-sourced pure package

- **Status:** Accepted and implemented
- **Date:** 2026-07-23
- **Decision:** Cricket commands and immutable events live in `packages/cricket-engine`; derived
  scorecards are projections and never the source of truth.
- **Consequences:** The same rules execute in API, offline scorer, tests, and replay workers.

## ADR-030: Outbox-backed disposable realtime

- **Status:** Accepted and implemented
- **Date:** 2026-07-24
- **Decision:** Socket delivery is driven by committed outbox rows and never becomes score truth.
- **Consequences:** Gateway restarts and reconnecting viewers recover from PostgreSQL snapshots and
  event history; a later worker can replace the in-process dispatcher.
