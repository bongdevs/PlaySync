# PlaySync Architecture

## 1. Status and scope

This document describes the target architecture and the concrete Milestone 1 foundation. Target components are marked as future where they are not implemented. Milestone 1 includes workspace boundaries, app bootstraps, centralized configuration, local infrastructure, Prisma client generation, health probes, and graceful shutdown. It does not include authentication, tenant data, scoring, realtime gateways, jobs, email, storage operations, or billing flows.

## 2. System context

| Component      | Local address           | Responsibility                                                                      |
| -------------- | ----------------------- | ----------------------------------------------------------------------------------- |
| `apps/web`     | `http://localhost:3000` | Marketing, organizer dashboard, public tournaments, and future super-admin routes   |
| `apps/scorer`  | `http://localhost:3001` | Installable, eventually offline-capable scorer                                      |
| `apps/overlay` | `http://localhost:3002` | Minimal transparent OBS Browser Source application                                  |
| `apps/api`     | `http://localhost:4000` | REST, future Socket.IO gateway, authorization, and orchestration                    |
| `apps/worker`  | process only            | Future BullMQ jobs, projections, notifications, and maintenance                     |
| PostgreSQL     | `localhost:5432`        | Durable transactional data and event history                                        |
| Valkey         | `localhost:6379`        | Redis-compatible queues, cache, leases, rate limits, and realtime coordination      |
| Mailpit        | SMTP `1025`, UI `8025`  | Local SMTP capture                                                                  |
| Upload root    | `./storage/uploads`     | Local filesystem backing; runtime contract is `/storage/uploads` when containerized |

No component needs a paid account or real domain in the local milestone.

## 3. Monorepo boundaries

```text
apps
├── web
├── scorer
├── overlay
├── api
└── worker

packages
├── config
├── database
├── ui
├── shared-types
├── validation
├── sports-core
├── cricket-engine
├── football-engine
├── billing-engine
├── overlay-sdk
├── eslint-config
└── typescript-config
```

Dependency direction:

1. `shared-types` and `validation` have no app dependency.
2. `sports-core` contains sport-neutral contracts.
3. Sport engines depend on `sports-core`, never on UI, Next.js, NestJS, database, queues, or one another.
4. `billing-engine` contains billing/entitlement domain concepts and never imports payment SDKs.
5. `ui` depends on React only and does not fetch data or contain domain rules.
6. `database` is infrastructure and is consumed only by server processes.
7. `config` is the only package allowed to read process environment values.
8. Apps compose packages and adapters; apps do not import other apps.

ESLint enforces the critical sport/domain prohibition against UI, framework, and database imports. Package manifests and TypeScript projects make other dependency direction explicit.

## 4. Runtime configuration

All environment access passes through Zod schemas in `@playsync/config`. Apps receive frozen, typed configuration. Malformed URLs, origins, ports, provider names, or required infrastructure locations fail before service startup.

Local defaults work without a `.env`. `.env.example` is the canonical copy template. LAN testing changes `HOST`, public URLs, CORS origins, and Socket.IO origins only. Business rules never contain a localhost URL.

`HOST=127.0.0.1` is the safe same-machine default. Set `HOST=0.0.0.0` deliberately for trusted LAN testing.

## 5. API and worker lifecycle

The NestJS API enables shutdown hooks. Database and Valkey probe providers release clients when the process receives a termination signal. The worker wraps dependencies in an idempotent lifecycle that:

1. connects PostgreSQL and Valkey before declaring ready;
2. records startup failure and exits non-zero if a dependency is unavailable;
3. disconnects dependencies in reverse order on `SIGINT` or `SIGTERM`;
4. tolerates repeated shutdown calls.

The worker does not process jobs in Milestone 1.

## 6. Health model

- `GET /health/live`: process liveness only; no dependency call.
- `GET /health`: concurrent PostgreSQL `SELECT 1` and Valkey `PING`; `200` when both are up, otherwise `503` with per-dependency status and latency.
- `/docs`: generated OpenAPI explorer.
- Each Next.js app exposes `/` and `/health` with its validated app/API addresses.

Liveness must remain usable during database failure. Readiness must not report healthy if either durable storage or coordination infrastructure is unavailable.

## 7. Target request and scoring flow

This flow is architectural, not implemented in Milestone 1:

1. A client sends an authenticated command with organization scope, match ID, expected match version, and idempotency key.
2. The API authenticates the session, resolves organization membership/assignment, validates the input schema, and checks entitlement.
3. The selected sport module validates the command against current projected state and emits one or more versioned domain events.
4. A database transaction locks the match/version, appends events with consecutive sequence numbers, updates a rebuildable snapshot, records audit/usage effects, and inserts an outbox event.
5. The API acknowledges the committed match version. It never acknowledges before commit.
6. A worker/outbox publisher sends the committed projection change through Valkey/Socket.IO.
7. Public pages and overlays receive only their purpose-built projections. Reconnect retrieves a snapshot/version before later deltas.

PostgreSQL remains the authority. Valkey loss may delay distribution but cannot erase an accepted score.

## 8. Realtime topology

Target Socket.IO namespaces/channels are separated by audience:

- authenticated organizer/scorer;
- public tournament/match;
- token-authenticated overlay.

Room names are derived server-side from authorized scope. A client cannot join an arbitrary organization room by presenting an ID. Horizontal instances publish through a Valkey adapter. Sequence/version metadata lets clients reject duplicates and request a fresh snapshot after a gap.

CORS and WebSocket origins use separate validated allowlists because future deployments may intentionally differ.

## 9. OBS overlay architecture

An overlay URL contains an opaque, high-entropy, revocable token scoped to a tournament/match, layout, allowed projection, and expiry policy. The token is stored hashed where practical and is not an organizer session.

The overlay app:

- has a transparent document background;
- retrieves minimal read-only state;
- subscribes to a scoped overlay room;
- resumes from a state version after reconnect;
- treats animation events as deduplicated, ephemeral render instructions;
- exposes no mutation or private organization data.

OBS Studio Browser Source loads the ordinary local URL in development. Milestone 11 implements
hashed token issue/rotation, enable/disable, optional expiry, scoped snapshot/WebSocket access, and
timing-only overlay session records.

## 10. Offline scorer strategy

Target controlled synchronization:

- cache the application shell and an authorized match package;
- store pending commands in IndexedDB using client UUID, local order, expected server version, and schema version;
- allow one primary writable scorer lease;
- submit queued commands sequentially after reconnect;
- remove a command only after server acknowledgement;
- stop replay on version conflict and preserve a recovery export;
- never merge unrestricted concurrent offline scorers automatically.

Service workers, IndexedDB, leases, and synchronization are not implemented in Milestone 1.

## 11. Provider boundaries

Future feature code depends on these ports:

| Port        | Local adapter                                       | Later adapter                                         |
| ----------- | --------------------------------------------------- | ----------------------------------------------------- |
| Storage     | `LocalStorageProvider` rooted at `/storage/uploads` | S3-compatible object storage                          |
| Email       | standard SMTP to Mailpit                            | production SMTP/API adapter behind the same mail port |
| Payment     | `FakePaymentProvider`                               | SSLCOMMERZ or another verified provider               |
| Queue/cache | Valkey via Redis protocol                           | managed Redis/Valkey-compatible service               |
| Database    | PostgreSQL                                          | managed PostgreSQL                                    |

Provider implementations belong in infrastructure/adapters, not domain packages. The provider contracts are implemented with the feature milestones that use them; Milestone 1 validates their selected names and connection configuration only.

## 12. Tenant isolation

Target isolation is defense in depth:

1. Session identifies the user, never the active organization by trust alone.
2. Every protected route derives an organization scope from an authorized resource/membership lookup.
3. Every tenant-owned table carries `organizationId`, including denormalized ownership where needed for safe queries and indexes.
4. Repositories require organization scope in their method signatures.
5. Child-resource lookup constrains both child ID and organization ID.
6. Realtime rooms, jobs, cache keys, file paths, and audit events include tenant scope.
7. Cross-tenant negative tests cover every major resource.

PostgreSQL row-level security may be evaluated later as an additional control, not a substitute for application authorization.

## 13. Portability

The local architecture and target production architecture use the same protocols and provider ports. Moving to production changes validated configuration and adapter selection, not sport rules or use cases. Production hosting, domains, TLS, monitoring, and managed services are explicitly outside this localhost milestone.

## 14. Presentation architecture

`packages/ui` owns semantic design tokens, accessible primitives, navigation structures, and shell
layouts. Apps may add composition-specific CSS, but they must consume the shared tokens and must not
fork primitives. UI has no dependency on database, API, worker, billing, or sport-engine packages.

The web application hosts marketing, authentication, organizer, public tournament, super-admin,
and component-preview routes. The scorer and overlay stay separate because their runtime,
interaction, and rendering constraints differ. The scorer uses large touch targets and persistent
mobile navigation. The overlay uses a transparent, fixed canvas with no application chrome.

## 15. Persistence architecture

The Prisma/PostgreSQL schema is implemented in `packages/database`. Platform identity and global
catalog records are separated from organization-owned records; every tenant record has a direct
`organizationId` for mandatory repository scoping and indexing.

The match aggregate uses optimistic `version` and `lastEventSequence` fields. Accepted future score
commands will atomically update that boundary, append `MatchEvent`, optionally update a rebuildable
`MatchSnapshot`, add `AuditLog`, and enqueue `OutboxEvent`. Milestone 3 supplies the persistence
contract only; it does not implement that scoring transaction or sport rules.

Historical foreign keys are restrictive and recoverable entities use soft deletion. PostgreSQL
check constraints and partial indexes live in reviewed migrations when Prisma cannot represent
them.

## 16. Authentication and organization request flow

1. The browser obtains a CSRF value from `GET /auth/csrf`.
2. Auth/recovery inputs are validated at the API boundary.
3. Login stores only a hashed opaque refresh credential and issues HTTP-only cookies.
4. `AccessGuard` verifies the access token and rechecks active session/user state.
5. `OrganizationPolicyGuard` resolves route permission metadata through a membership constrained
   by both user and `organizationId`.
6. The organization service performs a scoped operation and writes a tenant audit event.
7. Email links come from validated `WEB_PUBLIC_URL` and are delivered through SMTP.

The web app sends credentialed requests to the configured API origin and never stores credentials
in local storage. Active organization improves navigation but grants no authority by itself.

## 17. Tournament core architecture

Tournament commands are sport-independent. The tournament service owns lifecycle transitions,
global slug policy, tenant-scoped venue/member references, completed-record elevation, file
metadata, and audit writes. It does not import a cricket or football engine.

Every protected query includes `organizationId`; a route ID alone is never sufficient authority.
Public reads use a dedicated projection allowlist instead of removing fields from an internal
record after retrieval. This keeps organization IDs, assignments, settings, storage keys, and
audit data outside the public boundary.

Upload commands write through `StorageProvider`, then transactionally create `FileAsset`, link the
tournament, soft-retire the previous asset, and add an audit record. A failed database transaction
deletes the newly written local object. A future S3-compatible adapter can preserve the same
service contract.

## 18. Participant architecture

Participant management is isolated from sport scoring. Organization-owned teams and players can
be reused; a roster and registration always carry tournament scope. The API checks organization
membership before resolving every team, player, venue, official, registration, or roster ID.
Roster mutation is rejected after the configured lock timestamp, and jersey uniqueness is a
policy check rather than calculated score state. CSV import validates required columns before
creating rows and returns structured error-row results. No participant module imports UI or a
sport engine.

## 19. Fixture architecture

`packages/fixture-engine` is a pure deterministic package. It generates sport-independent
pairings and bracket dependencies for single matches, round robins, double round robins, and
knockouts; it also detects team, venue, and minimum-rest conflicts. The API fixture service
persists generated matches with a generated run ID, nullable participants for unresolved bracket
slots, and `MatchDependency` rows. Manual edits set `isManuallyEdited` and survive confirmed
regeneration. Public fixtures use an explicit projection and never expose tenant IDs or internal
dependency metadata.

## 20. Cricket domain engine

The cricket engine is framework-independent and imports only the sport descriptor contract.
The API may persist its `CricketEvent` objects as `MatchEvent` payloads, but the package itself
does not know Prisma, NestJS, React, or storage. Idempotency is keyed by command ID and stale
expected versions are rejected before mutation. State is rebuilt by reducing events in sequence,
which makes offline queues and server replay compatible with the same domain rules.

## 21. Scorer application boundary

`apps/scorer` is a thin client over the event API. It loads PostgreSQL-backed events and projects
them with `@playsync/cricket-engine`; local storage retains only selected match identifiers for
refresh recovery. Each submit uses a fresh UUID command ID and current event count as expected
version. Full offline queueing and conflict reconciliation are deferred.

## 22. Realtime delivery pipeline

Accepted scoring events, snapshots, and `OutboxEvent` rows are committed in one transaction.
`RealtimeGateway` dispatches pending outbox rows to `match:{matchId}` Socket.IO rooms after commit,
then marks them published. Clients receive a snapshot on join and use the public snapshot endpoint
as a 15-second fallback when disconnected. Delivery is deliberately disposable; PostgreSQL event
history and snapshots survive gateway restarts.
