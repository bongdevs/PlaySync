# PlaySync Database

## 1. Milestone 1 state

`packages/database` contains a PostgreSQL Prisma datasource, generated client factory, and no domain models or migrations. This is intentional: the core schema belongs to Milestone 3. Milestone 1 readiness executes a fixed `SELECT 1` through Prisma.

No migration was created in this milestone.

## 2. Schema principles for Milestone 3

- UUID/ULID-style public-safe identifiers; do not expose sequential database keys.
- UTC timestamps for instants and an IANA timezone on each tournament.
- `createdAt` and `updatedAt` on mutable entities; `deletedAt` where recoverability/history requires soft deletion.
- `organizationId` on every tenant-owned record, including records reachable through a tournament.
- Explicit foreign keys, uniqueness constraints, check constraints where Prisma permits, and indexes designed from query patterns.
- Optimistic `version` on mutable match aggregate state.
- Append-oriented `MatchEvent`; projections are rebuildable.
- Financial values are integer minor units plus ISO currency, never floating point.
- JSON payloads are versioned and validated at the domain boundary.

## 3. Planned entity groups

| Group               | Principal entities                                                                          |
| ------------------- | ------------------------------------------------------------------------------------------- |
| Identity            | `User`, `UserSession`, verification/reset tokens                                            |
| Tenant/RBAC         | `Organization`, `OrganizationMember`, `Role`, `Permission`, invitations, assignments        |
| Tournament          | `Sport`, `Tournament`, settings, venue, team, player, roster, official, match, participants |
| Scoring             | `MatchEvent`, `MatchSnapshot`, scorer lease, correction relation                            |
| Reliability         | `OutboxEvent`, job/idempotency records                                                      |
| Billing             | plan, feature, tournament entitlement, usage ledger, order/payment records                  |
| Files/communication | file asset, notification, email delivery                                                    |
| Governance          | audit log, data export/deletion request, consent/support access                             |

## 4. Ownership graph

An organization owns tournaments. A tournament owns its settings, registrations, fixture graph, matches, entitlements, public configuration, and tournament-scoped assets. A match belongs to one tournament and inherits the same organization, but stores `organizationId` directly to make tenant-safe access unavoidable and indexable.

Global sport definitions and platform plan templates are not tenant-owned. Organization-specific overrides/grants remain tenant-scoped.

## 5. Match event contract

Each accepted event will include:

- public-safe event ID;
- `organizationId`, `tournamentId`, `matchId`;
- consecutive match sequence number;
- resulting match version;
- command ID and idempotency key;
- sport code, event type, and event schema version;
- actor user/session or system identity;
- validated payload;
- client occurrence time where relevant and authoritative server creation time;
- correction/causation/correlation references.

Uniqueness:

- `(matchId, sequence)` is unique;
- `(matchId, idempotencyKey)` is unique for command processing;
- event ID is globally unique.

A correction appends an event that references/supersedes prior meaning. Routine correction does not overwrite or delete the original event.

## 6. Snapshot and rebuild

`MatchSnapshot` stores a projection plus the last included sequence/version. It accelerates reads but is not independent truth. Rebuild loads the last compatible snapshot or the empty sport state, replays later events in sequence, and produces the same state deterministically.

Snapshot schema/event upcasters are versioned. Unsupported historical versions fail visibly rather than being guessed.

## 7. Outbox consistency

The transaction that appends sporting events also inserts `OutboxEvent`. A worker claims unsent rows using safe concurrent locking, publishes an idempotent message, and records delivery attempts. Consumers deduplicate by outbox/event ID. Failed messages are retried and ultimately made visible for operations.

## 8. Entitlement usage

The first valid transition of a match to `LIVE` writes a unique usage-ledger entry in the same transaction as the transition. A locked entitlement row or equivalent serializable strategy prevents two concurrent final-credit starts. Deleting a match does not delete/refund its usage row.

## 9. Retention and deletion

Expiry never cascades deletion. Match history, usage, payments, and audit evidence have separate retention policies. Personal information is minimized/anonymized when eligible while historical sporting facts retain stable non-contact attribution where lawful and necessary.

Production retention durations are a launch decision in `SECURITY.md`; local databases contain test data only.

## 10. Local commands

```powershell
pnpm db:generate
pnpm db:migrate
pnpm db:studio
docker compose exec postgres pg_isready -U playsync -d playsync
```

`db:migrate` has nothing to apply until Milestone 3 creates the initial domain migration.
