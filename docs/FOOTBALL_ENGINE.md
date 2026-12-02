# Milestone 13: football engine, scorer, and live display

## Architecture

Football is implemented in `packages/football-engine` and does not add football branches to the
cricket engine. The API's shared scoring boundary reads the fixture's persisted sport code and
dispatches the ordered event stream to the matching engine.

PostgreSQL `MatchEvent` rows are the immutable source of truth. Every accepted command writes the
event, a full projected `MatchSnapshot`, and an outbox record in one transaction. Public clients,
the scorer, and OBS receive read-only projections; they cannot submit scores or calculated tables.

Tournament football settings live under the validated `TournamentSetting.rules.football`
namespace. This keeps the existing generic settings store production-portable without coupling
the cricket projection schema to football.

## Authoritative clock policy

The server never writes one event per second.

1. Starting or resuming a period writes one clock segment with `startedAt` and `startSecond`.
2. Pausing or ending a period closes that segment with `stoppedAt` and `endSecond`.
3. The visible clock is `startSecond + (now - startedAt)` only while the latest segment is open.
4. A paused projection always returns its stored `elapsedSeconds`, regardless of current time.
5. Second-half, extra-time-first, and extra-time-second segments have deterministic regulation
   offsets.
6. Added time is stored per playing period and does not manufacture tick events.
7. Every database snapshot contains the projected segments, running flag, elapsed seconds, and
   event sequence.
8. Reconnect and process restart rebuild the same state from ordered events and their authoritative
   timestamps.
9. OBS and browser clients calculate display ticks locally from `clockSeconds`, `clockRunning`,
   and the snapshot generation time. The next server event or fallback snapshot corrects drift.

## Corrections and discipline

`CANCEL_EVENT` and `CORRECT_EVENT` append audit events; they never edit or delete source history.
Rebuild first resolves the active source set and then deterministically replays it.

A second-yellow command requires an earlier yellow for that player and immediately records a red
dismissal. Tournament suspension projections use the configured yellow-card threshold and red-card
suspension length.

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

Open:

- Organizer football control: `http://localhost:3000/dashboard/tournaments/{tournamentId}/football`
- Football scorer: `http://localhost:3001` and select **Football**
- Public football table: `http://localhost:3000/tournaments/{slug}/football`
- Public match: `http://localhost:3000/tournaments/{slug}/matches/{matchId}/live`
- OBS scorebar: `http://localhost:3002/o/{secureToken}/scorebar`
- OBS animation: `http://localhost:3002/o/{secureToken}/event-animation`
- OBS points table: `http://localhost:3002/o/{secureToken}/points-table`
- Mailpit: `http://localhost:8025`

For LAN testing, set `HOST=0.0.0.0`, replace the four public URLs with the trusted LAN IP, and add
the LAN web, scorer, and overlay origins to `ALLOWED_ORIGINS` and `SOCKET_ALLOWED_ORIGINS` as shown
in `README.md`. Football code does not embed localhost URLs.

## Manual end-to-end checklist

1. Create a football tournament and two teams, then add at least 11 active roster players to each
   team.
2. Configure regulation, halves, extra time, shootout, squad/substitution limits, points, ranking,
   and suspension settings in the organizer football page.
3. Create and publish a public football fixture.
4. Open the scorer PWA, select Football, enter the organization, tournament, and match UUIDs, and
   load the real fixture.
5. Confirm both lineups. Verify a non-rostered player or fewer than 11 starters is rejected.
6. Start the match and first half. Verify the visible clock advances while the event count stays
   unchanged.
7. Pause for at least 10 seconds, refresh the scorer, and verify the clock remains paused at the
   same second. Resume and verify it continues from that second.
8. Record a goal and assist, own goal, penalty goal/miss, yellow, second yellow, direct red, and
   substitution. Verify the public timeline and OBS event animation update.
9. Cancel a goal, then correct another event. Refresh all clients and verify the rebuilt score and
   timeline remain identical.
10. End both halves. For a tied knockout match, run both extra-time periods and a penalty shootout.
    Verify completion is rejected while the shootout is tied.
11. Complete the match and verify result, points, goal difference, top scorer, clean sheets, and
    discipline projections.
12. Restart the API while the clock is paused. Verify the scorer, public page, and OBS restore the
    paused clock from PostgreSQL.
13. In OBS Studio, add scorebar, event-animation, playing-xi, points-table, and match-result Browser
    Sources. Verify transparent backgrounds at 1920x1080, 1280x720, 1080x1920, and 1080x1080.
14. Disconnect the network briefly. Preview may show reconnecting; broadcast output must retain its
    safe last state and recover from a snapshot without replaying old animations.
