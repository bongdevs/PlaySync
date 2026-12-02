# Milestone 14: packages, entitlements, and usage

## Architecture

Package rules are independent of payment providers. `packages/billing-engine` contains pure,
deterministic validity, feature, match-limit, concurrency, and upgrade calculations. The NestJS
API stores editable plan definitions, feature metadata, immutable tournament entitlement
snapshots, and an append-only usage ledger in PostgreSQL.

The only local payment adapter is `FakePaymentProvider`. Upgrade and extension endpoints call it
with a zero test amount and store its `fake_` reference for auditability. No gateway, cloud
account, domain, callback, or paid service is used.

Each entitlement belongs to one tournament. Upgrades create a new entitlement that explicitly
supersedes the prior record; they never transfer an entitlement to another tournament. Extensions
retain the same tournament assignment and append a ledger entry.

## Enforcement policy

- Tournament creation atomically assigns the editable `FREE` plan snapshot.
- Draft, ready, and scheduled fixtures consume no usage.
- `START_MATCH` acquires a PostgreSQL transaction-scoped advisory lock for the tournament.
- The API checks authoritative UTC validity, distinct tournament usage, and concurrent live
  matches before inserting the unique `MATCH_STARTED` ledger entry.
- The ledger write, match event, projection snapshot, outbox event, and match status transition
  commit in one transaction.
- A match that already has a usage entry may restart without another credit, including when its
  entitlement expires while play is in progress.
- Deleting or cancelling a started match does not delete or reverse its usage entry.
- Reads remain available after expiry. New starts and premium actions are rejected.
- The worker marks elapsed entitlements expired every minute. Authorization still compares
  `expiresAt` directly, so a delayed worker cannot extend access.
- Upgrade usage is counted across the tournament's complete ledger, not reset with a new plan.
- A forward-only rollout migration backfills one usage row for every historically started match,
  including retained soft-deleted match records, so adopting entitlements never grants extra
  credits.

API enforcement currently covers match starts, concurrent live matches, active scoring socket
capacity, tournament team registrations, tournament member assignments, basic overlay issuance,
custom branding/sponsor upload, and CSV export. Feature visibility in the UI is informational.

## Seeded editable plans

`FREE`, `STARTER`, `TOURNAMENT`, `LEAGUE`, and `UNLIMITED_EVENT` are inserted by the database
migration. Their match limits and validity match the milestone specification. Other capacity and
feature values are local defaults and may be edited by a platform administrator at `/admin`.
Existing tournament grants retain their historical plan snapshot when catalog values change.

## Exact Windows setup

```powershell
Set-Location D:\React\playsync
corepack enable
corepack prepare pnpm@10.34.4 --activate
Copy-Item .env.example .env -ErrorAction SilentlyContinue
pnpm install
docker compose up -d postgres valkey mailpit
docker compose ps
pnpm db:migrate:deploy
pnpm db:seed
pnpm db:test:integration
pnpm dev
```

To grant an existing local user platform-admin access for plan editing:

```powershell
docker compose exec postgres psql -U playsync -d playsync -c "UPDATE \"User\" SET \"isPlatformAdmin\" = true WHERE email = 'YOUR_LOCAL_EMAIL';"
```

Open:

- Plan and feature management: `http://localhost:3000/admin`
- Tournament package and usage: `http://localhost:3000/dashboard/tournaments/{tournamentId}/entitlement`
- API: `http://localhost:4000`
- Mailpit: `http://localhost:8025`

For LAN testing, set `HOST=0.0.0.0`, set the public URL variables to the selected LAN IP, and add
the LAN web, scorer, and overlay origins to `ALLOWED_ORIGINS` and
`SOCKET_ALLOWED_ORIGINS`. Entitlement business logic contains no origin or localhost constants.

## Manual end-to-end checklist

1. Run the setup commands and sign in as a local platform administrator.
2. Open `/admin`; verify the five seeded plans and entitlement feature catalog are loaded from the
   API, then edit a validity or capacity and reload to verify persistence.
3. Create a tournament. Open its package page and verify an auditable `FREE` grant, two remaining
   matches, and a 15-day validity period.
4. Create several draft/scheduled fixtures and verify usage remains zero.
5. Start one real match from the scorer and verify one `MATCH_STARTED` ledger row and one remaining
   credit.
6. Pause/restart the same match and verify usage remains one.
7. Start the second match. Attempt to start a third and verify the API returns
   `MATCH_LIMIT_REACHED`.
8. Set the plan to one remaining credit and send two different match-start requests concurrently;
   verify exactly one commits. The Docker integration test automates this case.
9. Verify a plan's concurrent-live setting blocks an additional match while the allowed number is
   live.
10. Verify team registration, tournament assignment, and authenticated scoring socket capacity
    stop at their configured limits.
11. On `FREE`, verify CSV export and custom branding/sponsor upload are rejected by the API while
    basic overlay issuance remains available.
12. Preview and apply a local fake upgrade. Verify the previous entitlement becomes superseded,
    prior match usage is retained, and a fake provider reference is recorded.
13. Apply an extension twice with the same idempotency key and verify only one ledger change is
    created.
14. Temporarily set `expiresAt` in PostgreSQL to the past. Verify public/private historical reads
    still work, new starts/premium actions fail, and the worker appends one expiry entry.
15. Let a match remain live while its entitlement expires; verify scoring can complete that match
    and no additional match can start.
16. Delete or cancel a started fixture and verify its usage is not automatically refunded.
