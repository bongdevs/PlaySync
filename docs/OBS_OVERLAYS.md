# Milestone 11: local OBS browser source overlays

## Architecture

The organizer studio is part of the web app on the configured `WEB_PUBLIC_URL`. It issues an
opaque 256-bit token through the authenticated API and builds Browser Source URLs using the
configured `OVERLAY_PUBLIC_URL`. The API stores only a SHA-256 token hash and an eight-character
display hint. A token is scoped to one organization, tournament, and UUID match.

The overlay app receives an allowlisted broadcast projection only. It cannot score, mutate a
match, or reuse an organizer session. Rotation and disable disconnect active sources. Optional
expiry is checked during HTTP snapshot recovery, socket subscription, and heartbeat validation.
The session log stores connection times, a random per-tab nonce, and preview status; it does not
store IP addresses or user-agent strings.

The overlay first obtains a complete snapshot, then subscribes through Socket.IO. Every reconnect
obtains a fresh snapshot before continuing. Animation event IDs and sequences are deduplicated so
reconnect or outbox replay cannot show the same animation twice.

Sponsor files use the `StorageProvider` interface and the local implementation writes below
`LOCAL_STORAGE_ROOT`, resolved from the configured `WORKSPACE_ROOT`. Sponsor and team assets are
served only through an active overlay token; the generic public upload route is not used for
unpublished matches. SMTP and billing remain behind `MailProvider` and `PaymentProvider`; local
development uses Mailpit and `FakePaymentProvider`.

## Exact Windows setup

Prerequisites: Git for Windows, Node.js 20.9 or newer, Corepack, Docker Desktop using Linux
containers, and optionally OBS Studio.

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
pnpm dev
```

Open:

- Web and overlay studio: `http://localhost:3000`
- Scorer PWA: `http://localhost:3001`
- Overlay app: `http://localhost:3002`
- API and Swagger: `http://localhost:4000`, `http://localhost:4000/docs`
- Mailpit inbox: `http://localhost:8025`

No cloud account, purchased domain, or real payment provider is used.

## LAN testing

Choose the Windows host LAN address shown by `ipconfig`, for example `192.168.1.50`, then change
the following values in `.env` (replace the example IP consistently):

```dotenv
HOST=0.0.0.0
WEB_PUBLIC_URL=http://192.168.1.50:3000
SCORER_PUBLIC_URL=http://192.168.1.50:3001
OVERLAY_PUBLIC_URL=http://192.168.1.50:3002
API_PUBLIC_URL=http://192.168.1.50:4000
LOCAL_STORAGE_PUBLIC_BASE_URL=http://192.168.1.50:4000/uploads
ALLOWED_ORIGINS=http://192.168.1.50:3000,http://192.168.1.50:3001,http://192.168.1.50:3002
SOCKET_ALLOWED_ORIGINS=http://192.168.1.50:3000,http://192.168.1.50:3001,http://192.168.1.50:3002
```

Restart `pnpm dev` after changing the environment. Allow inbound TCP ports 3000, 3001, 3002, and
4000 only on the trusted private network. PostgreSQL, Valkey, SMTP, and Mailpit do not need to be
exposed to another device.

## Organizer manual flow

1. Sign in, open a tournament, and select **Overlay studio**.
2. Select a match and issue a secure URL.
3. Select each overlay type and use **Copy URL**.
4. Save theme, position, scale, safe areas, team colors, font scale, and optional expiry.
5. Upload a PNG, JPG, or WebP sponsor logo and verify it is written below `storage/uploads`.
6. Disable the overlay and confirm the preview becomes unavailable.
7. Enable it, rotate the token, and confirm the old URL stops while the new URL works.
8. Score a delivery in the scorer PWA and confirm score, batters, bowler, last over, full
   scorecard, and points table update without refresh.
9. Disconnect the network briefly, reconnect, and confirm the latest snapshot appears.
10. On the event-animation preview, trigger FOUR, SIX, WICKET, and MATCH RESULT.

## OBS manual test checklist

- Add a Browser Source and paste a copied overlay URL.
- Test 1920×1080, 1280×720, 1080×1920, and 1080×1080 source dimensions.
- Confirm the page background is transparent and no scrollbar or navigation is visible.
- Confirm top/bottom and left/center/right placement respect configured safe areas.
- Confirm team colors, logos, sponsor logo, scale, and font scale remain legible in every canvas.
- Score from `localhost:3001`; confirm realtime updates arrive without refreshing the source.
- Stop and restart the API; confirm reconnect snapshot recovery shows the current score.
- Replay/reconnect after a boundary or wicket; confirm the animation does not run twice.
- Disable and rotate the source in the studio; confirm the loaded OBS source is disconnected.
- In preview, disconnected state is visible. In OBS output (no `preview` query), no technical error
  text is broadcast.
- Complete a match and confirm match result and tournament points data are server-derived.
