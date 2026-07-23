# PlaySync

PlaySync is a pnpm/Turborepo monorepo for a multi-tenant tournament, live-scoring, and
OBS broadcast platform. Milestone 2 adds the Universal Court design system and seven
application shells. Authentication and sports business features are intentionally absent.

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
pnpm dev
```

Open:

- Web: <http://localhost:3000>
- Design system: <http://localhost:3000/design-system>
- Authentication shell: <http://localhost:3000/auth>
- Organizer shell: <http://localhost:3000/dashboard>
- Public tournament shell: <http://localhost:3000/tournaments/demo>
- Super-admin shell: <http://localhost:3000/admin>
- Scorer: <http://localhost:3001>
- Overlay: <http://localhost:3002>
- API health: <http://localhost:4000/health>
- API liveness: <http://localhost:4000/health/live>
- OpenAPI: <http://localhost:4000/docs>
- Mailpit: <http://localhost:8025>

Run validation:

```powershell
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
```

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

These are provider boundaries for later milestones; no email, storage, or billing feature is
implemented yet.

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
