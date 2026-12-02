# PlaySync

PlaySync is a pnpm/Turborepo monorepo for a multi-tenant tournament, live-scoring, and
OBS broadcast platform. It covers authentication and organizations, cricket and football
tournaments, participants, fixtures, live scoring (with offline queueing), realtime public
pages, tokenized OBS overlays, standings/statistics, per-tournament entitlements, notifications,
and a platform admin area. Everything runs locally; see `docs/PROGRESS.md` for milestone status
and the remaining work before production.

## Workspace

- `apps/web` — Next.js web application (`3000`)
- `apps/scorer` — Next.js scorer PWA foundation (`3001`)
- `apps/overlay` — Next.js OBS overlay foundation (`3002`)
- `apps/api` — NestJS API and dependency health checks (`4000`)
- `apps/worker` — Node.js worker process foundation
- `packages/*` — shared configuration, database, UI, types, validation, and engine boundaries

## Windows prerequisites

Install:

- Node.js `20.9+` (Node.js 22 LTS recommended)
- Corepack/pnpm
- Docker Desktop using Linux containers
- Git

From PowerShell:

```powershell
Set-Location D:\React\playsync
corepack enable
Copy-Item .env.example .env
docker compose up -d
pnpm install
pnpm db:generate
pnpm db:migrate:deploy
pnpm db:seed
pnpm db:test:integration
pnpm dev
```

Open:

- Web: <http://localhost:3000>
- Design system: <http://localhost:3000/design-system>
- Registration: <http://localhost:3000/auth/register>
- Login: <http://localhost:3000/auth/login>
- Organizer access dashboard: <http://localhost:3000/dashboard>
- Public tournament shell: <http://localhost:3000/tournaments/demo>
- Super-admin shell: <http://localhost:3000/admin>
- Scorer: <http://localhost:3001>
- Overlay: <http://localhost:3002>
- API health: <http://localhost:4000/health>
- API liveness: <http://localhost:4000/health/live>
- OpenAPI: <http://localhost:4000/docs>
- Mailpit: <http://localhost:8025>

Milestone guides:

- Cricket standings and statistics: `docs/CRICKET_STATISTICS.md`
- Football engine, scorer, live page, and OBS: `docs/FOOTBALL_ENGINE.md`
- Packages, entitlements, usage, and local fake upgrades: `docs/ENTITLEMENTS.md`
- Platform super-admin and support operations: `docs/PLATFORM_OPERATIONS.md`

Run validation:

```powershell
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
```

Inspect the local database:

```powershell
pnpm db:studio
docker compose exec postgres psql -U playsync -d playsync -c "\dt"
docker compose exec postgres psql -U playsync -d playsync -c "SELECT code, name, \"nameBn\" FROM \"Sport\" ORDER BY code;"
```

`pnpm db:test:integration` creates/uses the isolated `playsync_test` PostgreSQL database configured
by `TEST_DATABASE_URL`; it does not delete or overwrite the local development database.

## Local-network testing

Find the development machine's private IPv4 address:

```powershell
ipconfig
```

Copy `.env.example` to `.env`, then change `HOST` to `0.0.0.0`, replace each public URL
with the LAN IP, and include both localhost and LAN origins in `ALLOWED_ORIGINS` and
`SOCKET_ALLOWED_ORIGINS`. Example for `192.168.1.50`:

```dotenv
HOST=0.0.0.0
WEB_PUBLIC_URL=http://192.168.1.50:3000
SCORER_PUBLIC_URL=http://192.168.1.50:3001
OVERLAY_PUBLIC_URL=http://192.168.1.50:3002
API_PUBLIC_URL=http://192.168.1.50:4000
ALLOWED_ORIGINS=http://localhost:3000,http://localhost:3001,http://localhost:3002,http://192.168.1.50:3000,http://192.168.1.50:3001,http://192.168.1.50:3002
SOCKET_ALLOWED_ORIGINS=http://localhost:3000,http://localhost:3001,http://localhost:3002,http://192.168.1.50:3000,http://192.168.1.50:3001,http://192.168.1.50:3002
```

Restart `pnpm dev`, allow Node.js through Windows Firewall only on trusted private
networks, and browse to the LAN URLs from another device. Business code never contains
localhost constants; URL selection comes from the validated configuration package.

## Health behavior

`GET /health/live` reports whether the API process is running. `GET /health` probes
PostgreSQL and Valkey and returns HTTP `200` when both are ready or `503` otherwise.
Frontend health pages display their validated identity and API endpoint.

## Local providers

- PostgreSQL, Valkey, and Mailpit run through `docker-compose.yml`.
- Uploads use the local provider root `./storage/uploads` (mounted as `/storage/uploads`
  when the API is containerized later).
- Email will use ordinary SMTP at Mailpit.
- Billing will use `FakePaymentProvider`.

`SmtpMailProvider`, `LocalStorageProvider`, and `FakePaymentProvider` implement replaceable
interfaces. Authentication, invitations, and notifications send real SMTP messages to Mailpit.
Uploads go through `LocalStorageProvider`. A real payment gateway is intentionally deferred.

## Milestone 4 manual end-to-end test

Run these exact commands in a new Windows PowerShell window:

```powershell
Set-Location D:\React\playsync
Copy-Item .env.example .env -ErrorAction SilentlyContinue
docker compose up -d
docker compose ps
pnpm install
pnpm db:generate
pnpm db:migrate:deploy
pnpm db:seed
pnpm dev
```

Then:

1. Open `http://localhost:3000/auth/register`, create an account with a 12+ character
   upper/lowercase/number password, and confirm the success state.
2. Open `http://localhost:8025`, open the verification email, and follow its localhost link.
3. Sign in at `http://localhost:3000/auth/login`; confirm the browser reaches `/dashboard`.
4. Create an organization, refresh the page, update its name, and confirm the data remains.
5. Invite a second email as `VIEWER`, open Mailpit, copy the invitation link, register/verify/sign
   in as that email in a private browser window, and accept the invitation.
6. As the owner, change the second account to `SCORER`, then remove it. Confirm attempting to
   remove or demote the only owner shows the final-owner error.
7. Sign in from a second browser, reload **Devices and sessions**, revoke that device, and confirm
   its next protected request returns to login. Test **Revoke all other sessions** as well.
8. Use **Forgot password**, follow the Mailpit reset link, set a new password, and confirm all
   previous sessions are revoked.
9. In browser developer tools, confirm auth cookies are `HttpOnly`, mutations carry
   `X-CSRF-Token`, and an unsafe request without that header receives `403`.
10. Confirm a member from organization A cannot load a copied organization B member URL/API ID;
    the API must return `404`, without disclosing the other tenant.

For LAN testing, apply the environment changes in **Local-network testing** before starting the
apps. Because cookies have no hardcoded domain, use the same configured LAN hostname/IP for both
web and API throughout a test session.

## Milestone 5 tournament manual test

Start the local stack with the exact PowerShell commands in **Milestone 4 manual end-to-end
test**, then sign in as an organization owner and:

1. Open `http://localhost:3000/dashboard/tournaments` and create a cricket tournament. Confirm
   reserved slugs such as `admin` are rejected and a slug already used by any organization is
   unavailable.
2. Edit its dates, registration window, location, contact details, sponsor, visibility, language,
   and public settings. If seeded tenant venues exist, choose a default venue.
3. Upload a JPG/PNG/WebP logo and cover plus a PDF rules document. Confirm the files appear under
   `D:\React\playsync\storage\uploads` and the UI reports each successful upload.
4. Assign an organization member to the tournament, remove the assignment, and confirm neither
   action exposes members from another organization.
5. Duplicate the tournament while it is still a draft. Confirm the copy receives a new slug and
   does not copy uploaded file ownership or member assignments.
6. Publish a public tournament and open its real public page at
   `http://localhost:3000/tournaments/<slug>`. Confirm a private tournament does not resolve
   through the public API.
7. Exercise only the lifecycle actions offered by the dashboard. Start a match only in a later
   milestone; the schema and service already prevent changing sport after a match starts.
8. Complete a tournament and confirm ordinary managers cannot edit it, while an owner with
   `tournaments.manage_completed` can. Archive it and confirm further edits are rejected.
9. In a second tenant, copy the first tournament ID into a protected API URL and confirm `404`.
   Inspect the public response and confirm it contains no `organizationId`, internal settings,
   assignments, audit data, or storage keys.
10. Run `pnpm db:test:integration` while PostgreSQL is available, followed by `pnpm check`.

For LAN testing, replace the localhost web/API origins with the configured `LAN_IP` values as
described above. No source change or real domain is needed.

## Milestone 6 participant manual test

1. Open `http://localhost:3000/dashboard/participants` as an organization manager. Create
   teams and players, then verify list search and pagination.
2. Edit team colors, manager details, status, player privacy, roles, and optional contacts.
3. Register a team for a tournament, approve/reject it, and confirm a copied registration ID
   from another organization returns `404`.
4. Add players to a roster. Confirm duplicate jersey numbers are rejected when enabled; mutate
   before `rosterLockAt`, then confirm locked writes return `ROSTER_LOCKED`.
5. Create venues with pitch/field names and officials for umpire, referee, scorer, and commissioner
   roles.
6. POST `{ "csv": "name,slug\\nExample,example" }` to the team/player import preview endpoints,
   fix reported rows, import, and download CSV exports.
7. Repeat protected requests with another organization ID and confirm tenant-safe `404` or
   permission responses. Match scoring remains out of scope.

## Milestone 2 manual UI checks

```powershell
Set-Location D:\React\playsync
Copy-Item .env.example .env -ErrorAction SilentlyContinue
pnpm install
pnpm dev
```

Open the routes listed above. Test the design-system light/dark switch and keyboard through all
controls. At narrow widths, verify the dashboard sidebar opens from the menu button and the scorer
controls remain touch-friendly. In OBS Studio, add `http://localhost:3002` as a Browser Source at
1920 by 1080 and verify the canvas outside the scorebar is transparent. See
`docs/DESIGN_SYSTEM.md` for the complete token, accessibility, and shell rules.

## Milestone 7 fixture checks

1. Start local services with `docker compose up -d postgres valkey mailpit`, copy `.env.example`
   to `.env`, and run `pnpm dev`.
2. Create a tournament and teams from the organizer UI, then call the protected matches endpoint
   at `http://localhost:4000/organizations/{organizationId}/tournaments/{tournamentId}/matches`.
3. Create a manual match, generate a single or double round robin/knockout, and verify the list
   contains scheduled matches and bracket slot labels.
4. Generate again without `confirmRegeneration` and verify the API rejects it; confirm manual
   matches remain after sending the flag.
5. Open `http://localhost:3000/tournaments/{slug}/fixtures` and verify only public fixtures are
   shown. Test duplicate teams, venue overlap, and minimum-rest warnings with conflicting times.

## Milestone 8 cricket engine checks

Run `pnpm --filter @playsync/cricket-engine test` and
`pnpm --filter @playsync/cricket-engine typecheck`. The package is intentionally UI-free. Build a
state with `createInitialState`, submit commands through `executeCommand`, persist returned events,
and rebuild with `rebuild(events, settings)`. Stale `expectedVersion` values fail with
`MATCH_VERSION_CONFLICT`; repeated command IDs are idempotent.

## Milestone 11 OBS overlay checks

The secure overlay architecture, exact Windows setup commands, configurable LAN-IP example,
organizer workflow, and OBS Studio manual checklist are in
[`docs/OBS_OVERLAYS.md`](docs/OBS_OVERLAYS.md).
