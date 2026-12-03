'use client';

import { EmptyState, PublicTournamentShell, Skeleton } from '@playsync/ui';
import { useEffect, useState } from 'react';
import { apiRequest } from '../../../../lib/api-client';
import { initials, TeamBadge } from '../../public-match-list';

type PlayerResponse = {
  tournament: { name: string; status: string };
  current: {
    runs: number;
    innings: number;
    notOuts: number;
    highestScore: number;
    battingAverage: string | number | null;
    battingStrikeRate: string | number;
    fours: number;
    sixes: number;
    wickets: number;
    bowlingAverage: string | number | null;
    economy: string | number;
    bowlingStrikeRate: string | number | null;
    bestBowlingWickets: number;
    bestBowlingRuns: number;
    maidens: number;
    catches: number;
    stumpings: number;
    runOuts: number;
    playerOfMatchAwards: number;
    player: { displayName: string; playingRoles?: unknown };
    team: { id: string; name: string; shortName: string | null } | null;
  };
  career: {
    matches: number;
    runs: number;
    wickets: number;
    battingAverage: number | null;
    strikeRate: number;
    bowlingAverage: number | null;
    economy: number;
  };
  history: Array<{
    tournamentId: string;
    runs: number;
    wickets: number;
    tournament: { name: string; slug: string };
    team: { name: string } | null;
  }>;
};

const ROLE_LABELS: Record<string, string> = {
  BATTER: 'Batter',
  BOWLER: 'Bowler',
  ALL_ROUNDER: 'All-rounder',
  WICKETKEEPER: 'Wicketkeeper',
};

const fixed = (number: string | number | null) =>
  number === null || Number.isNaN(Number(number)) ? '—' : Number(number).toFixed(2);

function StatTile({
  label,
  value,
  accent,
}: {
  label: string;
  value: string | number;
  accent?: boolean;
}) {
  return (
    <div className={`pp-tile${accent ? ' pp-tile--accent' : ''}`}>
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}

export function PublicPlayerClient({
  apiUrl,
  slug,
  playerId,
}: {
  apiUrl: string;
  slug: string;
  playerId: string;
}) {
  const [data, setData] = useState<PlayerResponse>();
  const [error, setError] = useState('');
  useEffect(() => {
    apiRequest<PlayerResponse>(
      apiUrl,
      `/public/tournaments/${encodeURIComponent(slug)}/players/${playerId}`,
    )
      .then(setData)
      .catch((caught: unknown) =>
        setError(caught instanceof Error ? caught.message : 'Player unavailable.'),
      );
  }, [apiUrl, playerId, slug]);

  const root = `/tournaments/${encodeURIComponent(slug)}`;
  const team = data?.current.team;
  const links = [
    { label: '← Tournament', href: root },
    ...(team ? [{ label: team.shortName || team.name, href: `${root}/teams/${team.id}` }] : []),
    { label: 'Standings & stats', href: `${root}/standings` },
  ];
  if (error)
    return (
      <PublicTournamentShell tournament="Player" slug={slug} links={links}>
        <div className="tournament-content">
          <EmptyState title="Player unavailable" description={error} />
        </div>
      </PublicTournamentShell>
    );
  if (!data)
    return (
      <PublicTournamentShell tournament="Player" slug={slug} links={links}>
        <div className="tournament-content">
          <Skeleton lines={10} />
        </div>
      </PublicTournamentShell>
    );

  const player = data.current;
  const batted = player.innings > 0;
  const bowled = player.wickets > 0 || player.maidens > 0 || Number(player.economy) > 0;
  const dismissals = player.catches + player.stumpings + player.runOuts;
  // The organizer's squad role wins; otherwise infer it from meaningful contributions only,
  // so a batter who bowled one wicketless over is not called an all-rounder.
  const registered = (Array.isArray(player.player.playingRoles) ? player.player.playingRoles : [])
    .map((value) => (typeof value === 'string' ? ROLE_LABELS[value] : undefined))
    .filter((value): value is string => Boolean(value));
  const batsWell = player.runs >= 20 || (player.innings > 0 && player.runs / player.innings >= 15);
  const bowlsWell = player.wickets > 0;
  const role = registered.length
    ? registered.join(' · ')
    : batsWell && bowlsWell
      ? 'All-rounder'
      : bowlsWell
        ? 'Bowler'
        : batsWell
          ? 'Batter'
          : 'Squad player';

  return (
    <PublicTournamentShell
      tournament={data.tournament.name}
      status={data.tournament.status}
      slug={slug}
      links={links}
    >
      <section className="tp-hero">
        <div className="tp-hero__inner">
          <span className="pp-avatar" aria-hidden="true">
            {initials(player.player.displayName).slice(0, 2)}
          </span>
          <div className="tp-hero__text">
            <small>{data.tournament.name}</small>
            <h1>{player.player.displayName}</h1>
            <div className="tp-hero__chips">
              {team ? (
                <a className="th-tag pp-team" href={`${root}/teams/${team.id}`}>
                  <TeamBadge name={team.name} size="xs" />
                  {team.name}
                </a>
              ) : null}
              <span className="th-tag">{role}</span>
              {player.playerOfMatchAwards ? (
                <span className="th-tag pp-potm">
                  🏅 {player.playerOfMatchAwards}× Player of the match
                </span>
              ) : null}
            </div>
          </div>
          <dl className="tp-hero__stats">
            <div>
              <dt>Runs</dt>
              <dd>{player.runs}</dd>
            </div>
            <div>
              <dt>Wickets</dt>
              <dd>{player.wickets}</dd>
            </div>
            <div>
              <dt>Catches</dt>
              <dd>{player.catches}</dd>
            </div>
          </dl>
        </div>
      </section>

      <div className="tournament-content th-content">
        <div className="pp-grid">
          <section className="th-panel">
            <header>
              <h2>🏏 Batting</h2>
            </header>
            {batted ? (
              <div className="pp-tiles">
                <StatTile label="Runs" value={player.runs} accent />
                <StatTile label="Highest" value={player.highestScore} />
                <StatTile label="Average" value={fixed(player.battingAverage)} />
                <StatTile label="Strike rate" value={fixed(player.battingStrikeRate)} />
                <StatTile label="Innings" value={player.innings} />
                <StatTile label="Not outs" value={player.notOuts} />
                <StatTile label="Fours" value={player.fours} />
                <StatTile label="Sixes" value={player.sixes} />
              </div>
            ) : (
              <p className="th-empty">Has not batted in this tournament yet.</p>
            )}
          </section>
          <section className="th-panel">
            <header>
              <h2>🎯 Bowling</h2>
            </header>
            {bowled ? (
              <div className="pp-tiles">
                <StatTile label="Wickets" value={player.wickets} accent />
                <StatTile
                  label="Best"
                  value={`${player.bestBowlingWickets}/${player.bestBowlingRuns}`}
                />
                <StatTile label="Economy" value={fixed(player.economy)} />
                <StatTile label="Average" value={fixed(player.bowlingAverage)} />
                <StatTile label="Strike rate" value={fixed(player.bowlingStrikeRate)} />
                <StatTile label="Maidens" value={player.maidens} />
              </div>
            ) : (
              <p className="th-empty">Has not bowled in this tournament yet.</p>
            )}
          </section>
          <section className="th-panel">
            <header>
              <h2>🧤 Fielding</h2>
            </header>
            {dismissals ? (
              <div className="pp-tiles">
                <StatTile label="Catches" value={player.catches} accent />
                <StatTile label="Stumpings" value={player.stumpings} />
                <StatTile label="Run outs" value={player.runOuts} />
              </div>
            ) : (
              <p className="th-empty">No fielding dismissals yet.</p>
            )}
          </section>
          <section className="th-panel">
            <header>
              <h2>Career on PlaySync</h2>
            </header>
            <div className="pp-tiles">
              <StatTile label="Matches" value={data.career.matches} accent />
              <StatTile label="Runs" value={data.career.runs} />
              <StatTile label="Wickets" value={data.career.wickets} />
              <StatTile label="Bat avg" value={fixed(data.career.battingAverage)} />
              <StatTile label="Strike rate" value={fixed(data.career.strikeRate)} />
              <StatTile label="Economy" value={fixed(data.career.economy)} />
            </div>
            {data.history.length ? (
              <ul className="pp-history">
                {data.history.map((row) => (
                  <li key={row.tournamentId}>
                    <a href={`/tournaments/${encodeURIComponent(row.tournament.slug)}/standings`}>
                      <span>
                        <strong>{row.tournament.name}</strong>
                        <small>{row.team?.name || '—'}</small>
                      </span>
                      <b>
                        {row.runs} r · {row.wickets} w
                      </b>
                    </a>
                  </li>
                ))}
              </ul>
            ) : null}
          </section>
        </div>
      </div>
    </PublicTournamentShell>
  );
}
