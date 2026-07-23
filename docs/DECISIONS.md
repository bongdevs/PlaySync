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

- **Status:** Accepted (target for Milestone 3+)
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
