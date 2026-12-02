# PlaySync Master Plan

## 1. Purpose

PlaySync is a multi-tenant platform for organizing tournaments, scoring matches live, publishing public results, and feeding transparent, read-only graphics to OBS Studio. Cricket and football are the first sport modules. The core platform must accept later modules such as hockey, basketball, and volleyball without changing tenant, tournament, billing, identity, realtime, or overlay foundations.

This document controls scope and delivery order. Product behavior is detailed in [PRODUCT_REQUIREMENTS.md](./PRODUCT_REQUIREMENTS.md); technical boundaries are detailed in [ARCHITECTURE.md](./ARCHITECTURE.md).

## 2. Milestone 0 constraints

- This milestone produces documentation and the explicitly requested local infrastructure definition only.
- No application, API, database schema, UI, or scoring implementation is included.
- Development must require no paid service, real domain, or production account.
- Local defaults are web `3000`, scorer `3001`, overlay `3002`, API `4000`, PostgreSQL `5432`, Valkey `6379`, Mailpit SMTP `1025`, and Mailpit UI `8025`.
- A configurable LAN host must be usable without changing business logic.
- Production services remain future replaceable providers, not current dependencies.

## 3. Product modules

1. Identity and sessions.
2. Organizations, membership, invitations, and role-based access.
3. Sport-independent tournament management.
4. Teams, players, rosters, venues, and officials.
5. Formats, scheduling, fixtures, and match assignments.
6. Append-oriented scoring commands and events.
7. Cricket engine and scorer.
8. Football engine and scorer.
9. Realtime projections and public tournament pages.
10. Tokenized OBS overlay feeds.
11. Entitlements, packages, usage, and provider-independent billing.
12. Offline scorer synchronization.
13. Files, email, notifications, and background jobs.
14. Audit, support, super-admin, export, retention, and operations.

## 4. Delivery principles

- Server-side domain rules are authoritative.
- Calculated scores are rebuildable projections; accepted match events are the durable source.
- All tenant-owned access is organization-scoped and authorization is checked at the API boundary and domain operation.
- Mutations that can be retried use idempotency keys.
- Realtime delivery is an optimization over durable state, never the only record.
- Provider integrations depend on interfaces. Initial implementations are local filesystem storage, SMTP to Mailpit, and fake payments.
- Accessibility, English-only product copy, responsive behavior, and meaningful error/loading/empty states are acceptance criteria.
- Deferred functionality is not represented by nonfunctional controls.

## 5. MVP and deferred scope

### MVP launch scope

- Registration, verified identity, sessions, organization membership, and initial roles.
- Cricket and football tournaments; team, roster, venue, official, fixture, and assignment management.
- Cricket ball-by-ball and football event/minute-based live scoring.
- Public tournament, fixture, match, standings, and basic statistic pages.
- Realtime score updates and tokenized OBS scorebars/essential event graphics.
- Per-tournament free and paid entitlements, using `FakePaymentProvider` during local milestones.
- Installable scorer shell; controlled cricket-first offline command queue before launch.
- Consistent English UI content across organizer, scorer, public, and overlay surfaces.
- Audit history, backups, tenant isolation tests, and documented recovery.

### Deferred until its named milestone or a later release

- Real payment providers, production email, managed hosting, object storage, purchased domains, error-monitoring vendors, and CDNs.
- Additional sports beyond cricket and football.
- Native mobile apps, unrestricted concurrent offline scoring, advanced video production, automated highlights, fantasy sports, betting, ticketing, federation integrations, and marketplace features.
- Custom domains, public API access, advanced sponsor analytics, push engagement, and social cards unless enabled by a paid entitlement and completed milestone.
- Formal regulatory/security certification; the project may document controls but must not claim certification without independent assessment.

## 6. Milestones and Definition of Done

Every milestone is complete only when its stated behavior is implemented end to end, authorization and failure paths are tested, relevant documentation and `PROGRESS.md` are updated, and lint, typecheck, relevant tests, and builds pass. A UI without a working backend path does not meet the definition.

|   # | Milestone                              | Definition of Done                                                                                                                                                                                                                |
| --: | -------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
|   0 | Product specification and architecture | All eleven required documents and local Compose definition exist; cricket/football scope, package rules, provider boundaries, MVP/deferred scope, and localhost/LAN setup are consistent; no features are coded.                  |
|   1 | Monorepo and local environment         | All five apps start from the workspace; health checks cover API, PostgreSQL, and Valkey; Mailpit and upload storage are configured; CI validates the workspace; no domain features exist.                                         |
|   2 | Design system and shells               | Shared accessible components and all application shells work responsively; scorer is touch-friendly; overlay is transparent; English typography works; no duplicated app-specific primitives.                                     |
|   3 | Core database/domain                   | Migration, indexes, tenant ownership, append-oriented events, snapshots, outbox, seed data, factories, and schema tests pass.                                                                                                     |
|   4 | Authentication, organizations, RBAC    | Registration through recovery, session rotation/revocation, invitations, role policies, final-owner protection, audit, and cross-tenant tests work with Mailpit locally.                                                          |
|   5 | Tournament core                        | Cricket and football tournaments can be created and transitioned; public approved data is visible; slug, editing, audit, and role restrictions are enforced.                                                                      |
|   6 | Teams and participants                 | Teams, players, rosters, venues, officials, assignments, and validated CSV flows work; unauthorized edits are blocked.                                                                                                            |
|   7 | Formats and fixtures                   | MVP formats generate valid fixtures including byes; conflicts are reported; locked/played fixtures are protected; public schedules update.                                                                                        |
|   8 | Cricket rules engine                   | A complete innings rebuilds deterministically from events; validation, corrections, undo semantics, and edge cases pass independently of UI.                                                                                      |
|   9 | Cricket scorer PWA                     | A scorer can complete a match on mobile; duplicate submissions are idempotent; refresh restores state; illegal actions and unsafe corrections are blocked.                                                                        |
|  10 | Realtime and public live score         | Authorized score mutations reach public projections promptly; reconnect retrieves a current snapshot plus subsequent events; restart loses no accepted score; private data is absent.                                             |
|  11 | OBS overlays                           | Tokenized read-only overlays update without refresh, remain transparent, survive reconnect without duplicate animation, and stop working after token rotation/revocation.                                                         |
|  12 | Cricket standings/statistics           | Points, NRR policy, player summaries, result confirmation, rebuild, CSV export, and tournament completion pass known-reference and edge-case tests.                                                                               |
|  13 | Football module                        | Server-authoritative clock, event corrections, cards, substitutions, extra time/shootout, standings, public display, and OBS operate without cricket-engine coupling.                                                             |
|  14 | Packages and usage                     | API feature guards enforce per-tournament limits; first match start consumes usage atomically once; concurrency cannot exceed the final credit; expired data remains readable; upgrades/extensions are modeled.                   |
|  15 | Payment architecture                   | Provider-neutral orders and verified, idempotent activation work; local automated/manual flows use the fake provider; a real provider is not required for local completion.                                                       |
|  16 | Offline scoring                        | Pending commands survive reload/restart, synchronize in order and idempotently, expose conflicts without data loss, support recovery export, and enforce one writable offline lease.                                              |
|  17 | Sponsors and notifications             | Entitled sponsor placements and queue-based notifications work; preferences/unsubscribe work; preview impressions are excluded; abuse and URL controls are tested.                                                                |
|  18 | Super-admin/support                    | Platform administration is separately authorized; sensitive actions require confirmation and audit; support access is reasoned, time-limited, and visibly disclosed.                                                              |
|  19 | Security and resilience                | Major-resource tenant isolation tests pass; upload, auth, WebSocket, overlay, secrets, retention, export/deletion controls are reviewed; backup restore is proven in a separate local database.                                   |
|  20 | Full QA and load testing               | Critical journeys pass; failures are reported, not hidden; measurable latency/error targets are assessed; no critical launch blocker remains.                                                                                     |
|  21 | Production deployment and CI/CD        | Deferred during the localhost milestone. When authorized later: isolated environments, health/readiness, migrations, rollback, monitoring, backup, TLS, and production verification all pass without weakening local portability. |
|  22 | Beta launch                            | Several real tournaments/matches finish; no critical scoring fault remains; OBS works in a real stream; organizers can self-serve with an active support process.                                                                 |
|  23 | Public launch                          | No critical/high launch blocker remains; scoring, payment, OBS, support, monitoring, backups, legal content, and public registration are launch-ready.                                                                            |
|  24 | Future sport plugins                   | A third sport can implement the documented sport contract, register capabilities, validate commands, project state, and expose statistics without changes to core tournament or tenant models.                                    |

## 7. Local development setup (Windows PowerShell)

Prerequisites: Git, Node.js LTS, pnpm via Corepack, Docker Desktop with Linux containers, and optionally OBS Studio. No cloud account or domain is required.

```powershell
Set-Location D:\React\playsync
corepack enable
docker compose pull
docker compose up -d
docker compose ps
docker compose exec postgres pg_isready -U playsync -d playsync
docker compose exec valkey valkey-cli ping
Invoke-WebRequest http://localhost:8025/api/v1/info
```

When Milestone 1 creates the workspace:

```powershell
Copy-Item .env.example .env
pnpm install
pnpm dev
```

Use `localhost` for same-machine testing. For LAN testing, find the development machine IPv4 address and set the documented environment host/origin variables; do not edit source:

```powershell
ipconfig
$env:PLAYSYNC_LAN_HOST = "192.168.1.50"
pnpm dev
```

The app servers must bind to `0.0.0.0` only when LAN testing is enabled. Windows Firewall prompts should be allowed only on trusted private networks. The expected browser targets are:

- `http://localhost:3000` web
- `http://localhost:3001` scorer PWA
- `http://localhost:3002` overlay
- `http://localhost:4000` API and Swagger path defined by Milestone 1
- `http://localhost:8025` Mailpit

For OBS, add a Browser Source using an overlay URL issued by the local app, set the required canvas dimensions, enable refresh when the scene becomes active only if desired, and verify transparency plus live updates.

Stop services without deleting data:

```powershell
docker compose stop
```

Remove containers while preserving named volumes:

```powershell
docker compose down
```

Deleting named volumes is intentionally not part of normal setup because it destroys local database and Valkey data.

## 8. Configuration contract

Milestone 1 must validate configuration before an app starts. Required conceptual variables:

| Concern     | Variables                                                                                                  |
| ----------- | ---------------------------------------------------------------------------------------------------------- |
| Public URLs | `WEB_PUBLIC_URL`, `SCORER_PUBLIC_URL`, `OVERLAY_PUBLIC_URL`, `API_PUBLIC_URL`                              |
| Bind/LAN    | `HOST`, `WEB_PORT`, `SCORER_PORT`, `OVERLAY_PORT`, `API_PORT`, `ALLOWED_ORIGINS`, `SOCKET_ALLOWED_ORIGINS` |
| Data        | `DATABASE_URL`, `VALKEY_URL`                                                                               |
| Email       | `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_FROM`                                                       |
| Storage     | `STORAGE_DRIVER=local`, `LOCAL_STORAGE_ROOT`, `LOCAL_STORAGE_PUBLIC_BASE_URL`                              |
| Payment     | `PAYMENT_PROVIDER=fake`                                                                                    |
| Auth        | session/signing secrets, cookie name, cookie security and same-site policy                                 |

For local defaults, `LOCAL_STORAGE_ROOT` is `/storage/uploads` in the API/worker runtime. A Windows host directory may be mounted there later. Business logic consumes typed configuration or provider interfaces and never embeds origin strings.

## 9. Manual Milestone 0 verification

1. Run `docker compose config`; confirm only PostgreSQL, Valkey, and Mailpit services.
2. Run the setup commands above and confirm all three services are healthy.
3. Confirm `http://localhost:8025/readyz` returns `200`, then send a test SMTP message to `localhost:1025` using any SMTP-capable client and confirm it appears at `http://localhost:8025`.
4. Review the role/permission matrix and lifecycle transition tables with product stakeholders.
5. Confirm unresolved commercial values in [BILLING_RULES.md](./BILLING_RULES.md) remain explicit decisions rather than hidden assumptions.
6. Confirm no `apps/`, `packages/`, migrations, API routes, or UI features were created in this milestone.
