# Milestone 12: cricket standings, statistics, and tournament completion

## Source of truth

Public clients can only read statistics. The result-confirmation endpoint accepts an optional
`playerOfMatchId`; it does not accept scores, wickets, points, NRR, winners, or other calculated
totals. The API derives the outcome from the match participants, server-owned match state, and
ordered `MatchEvent` history.

Confirmed results are stored separately from rebuildable projections. Team standings and player
statistics carry a projection version and rebuild timestamp. An OWNER or ADMIN can atomically
replace those projections with a rebuild from confirmed source matches. Socket delivery and old
snapshots are never used as calculation authority.

## Net Run Rate policy

PlaySync uses legal balls internally and converts to overs only for display. This avoids treating
`19.5` overs as a decimal number.

For every confirmed, on-field match:

1. Team run rate is `total runs scored × balls per over ÷ effective legal balls faced`.
2. Opponent run rate is `total runs conceded × balls per over ÷ effective legal balls bowled`.
3. NRR is team run rate minus opponent run rate.
4. A side bowled out uses its full scheduled innings quota as the effective ball count, even when
   all wickets fell earlier.
5. A successful chase uses the actual legal balls faced.
6. A completed innings that was not all out uses its actual legal balls.
7. Tied matches contribute both completed innings to NRR.
8. Abandoned/no-result matches and walkovers do not contribute runs or balls to NRR.
9. Incomplete or unconfirmed matches do not affect standings or NRR.
10. The displayed NRR is rounded, but ranking uses the unrounded deterministic value.

The default ranking order is points, wins, NRR, then stable team ID. Organizers may choose an
ordered subset of points, wins, NRR, run rate, and name. A stable team-ID comparison is always the
final deterministic tie-break.

## Player statistics policy

- Batting innings are counted when a player appears in the rebuilt innings batter map.
- Batting average is runs divided by dismissals; it is `null` when the player has no dismissals.
- Batting strike rate is runs per 100 legal balls faced.
- Bowler-conceded runs exclude byes, leg byes, and penalty runs.
- Bowling average is conceded runs divided by wickets credited to the bowler.
- Economy is conceded runs per six legal balls.
- Bowling strike rate is legal balls per credited wicket.
- Run outs, retired out, and timed out are not credited to the bowler.
- A maiden is a completed over with zero runs conceded by its bowler.
- Catches, stumpings, and run outs are attributed from the wicket event's `fielderId`, `fielder`,
  or distinct `fielders` list.
- Historical player pages aggregate persisted projections from published tournaments.

## Exact Windows setup and migration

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

- Organizer statistics: `http://localhost:3000/dashboard/tournaments/{tournamentId}/statistics`
- Public standings: `http://localhost:3000/tournaments/{slug}/standings`
- API documentation: `http://localhost:4000/docs`
- Mailpit: `http://localhost:8025`

For LAN testing, replace the public URLs and allowed origins in `.env` with the trusted host LAN
IP as described in `README.md`; no route in this milestone embeds `localhost`.

## Manual end-to-end checklist

1. Create or open a cricket tournament, register two teams, add rostered players, and create a
   fixture.
2. Score both innings in the scorer PWA and complete the match event stream.
3. Open the organizer statistics page, optionally choose player of the match, and confirm the
   server-derived result.
4. Verify the standings, batting, bowling, and fielding projections change without submitting any
   totals.
5. Change points or qualification places and verify the projections are rebuilt.
6. As OWNER or ADMIN, run **Rebuild projections** and verify the same values return.
7. Download CSV and verify team and player sections.
8. Open the public standings, team, and player links.
9. Confirm an abandoned match and verify no-result points apply without NRR changes.
10. Configure a walkover winner on the server-owned fixture, confirm it, and verify walkover points
    apply without NRR changes.
11. Attempt confirmation before both innings are complete and verify the API rejects it.
12. Confirm all playable matches, complete the tournament, and verify the winner and runner-up are
    derived from the final result or standings.
