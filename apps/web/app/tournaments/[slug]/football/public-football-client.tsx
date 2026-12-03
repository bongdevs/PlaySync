'use client';

import { EmptyState, PublicTournamentShell, Skeleton } from '@playsync/ui';
import { useEffect, useState } from 'react';
import { apiRequest } from '../../../lib/api-client';

type TeamRef = {
  name: string;
  shortName?: string | null;
  primaryColor?: string | null;
} | null;
type PlayerRef = { displayName: string } | null;

type Summary = {
  tournament: { name: string; status: string };
  settings: {
    playersPerSide?: number;
    regulationMinutes: number;
    halfMinutes?: number;
    substitutionLimit: number;
    pointsForWin: number;
    pointsForDraw: number;
  };
  standings: Array<{
    teamId: string;
    rank: number;
    played: number;
    won: number;
    drawn: number;
    lost: number;
    goalsFor: number;
    goalsAgainst: number;
    goalDifference: number;
    points: number;
    team: TeamRef;
  }>;
  topScorers: Array<{ playerId: string; goals: number; assists: number; player: PlayerRef }>;
  cleanSheets: Array<{ playerId: string; cleanSheets: number; player: PlayerRef }>;
  discipline?: Array<{
    playerId: string;
    yellowCards: number;
    redCards: number;
    suspensionMatches?: number;
    player: PlayerRef;
  }>;
  matches: Array<{
    id: string;
    code: string;
    status: string;
    roundLabel?: string | null;
    scheduledAt?: string | null;
    participants: Array<{ side: string; team: TeamRef }>;
    state: {
      score: Record<'HOME' | 'AWAY', number>;
      phase: string;
      result?: { winner?: string; draw: boolean };
    };
  }>;
};

const phaseLabel: Record<string, string> = {
  PRE_MATCH: 'Upcoming',
  FIRST_HALF: '1st half',
  HALF_TIME: 'Half-time',
  SECOND_HALF: '2nd half',
  FULL_TIME: 'Full-time',
  EXTRA_TIME_FIRST: 'Extra time',
  EXTRA_TIME_BREAK: 'ET break',
  EXTRA_TIME_SECOND: 'Extra time',
  SHOOTOUT: 'Penalties',
  COMPLETED: 'Full-time',
  ABANDONED: 'Abandoned',
};

function teamBadge(team: TeamRef, fallback: string) {
  const label = (team?.shortName || team?.name || fallback).slice(0, 3).toUpperCase();
  return (
    <span
      className="tw-team__badge"
      style={{ background: team?.primaryColor ?? '#334155' }}
      aria-hidden="true"
    >
      {label}
    </span>
  );
}

export function PublicFootballClient({ apiUrl, slug }: { apiUrl: string; slug: string }) {
  const [data, setData] = useState<Summary>();
  const [error, setError] = useState('');
  useEffect(() => {
    const load = () =>
      apiRequest<Summary>(apiUrl, `/public/tournaments/${encodeURIComponent(slug)}/football`)
        .then(setData)
        .catch((caught: unknown) =>
          setError(caught instanceof Error ? caught.message : 'Football table unavailable.'),
        );
    void load();
    // Live scores on the fixtures list refresh on their own.
    const timer = window.setInterval(() => void load(), 30_000);
    return () => window.clearInterval(timer);
  }, [apiUrl, slug]);
  if (error && !data)
    return (
      <PublicTournamentShell tournament="Football" slug={slug}>
        <div className="tournament-content">
          <EmptyState title="Football table unavailable" description={error} />
        </div>
      </PublicTournamentShell>
    );
  if (!data)
    return (
      <PublicTournamentShell tournament="Football" slug={slug}>
        <div className="tournament-content">
          <Skeleton lines={10} />
        </div>
      </PublicTournamentShell>
    );

  const side = (match: Summary['matches'][number], which: 'HOME' | 'AWAY') =>
    match.participants.find((entry) => entry.side === which)?.team ?? null;
  const live = data.matches.filter((match) => ['LIVE', 'PAUSED'].includes(match.status));
  const size = data.settings.playersPerSide ?? 11;
  const half = data.settings.halfMinutes ?? data.settings.regulationMinutes / 2;

  return (
    <PublicTournamentShell
      tournament={data.tournament.name}
      status={data.tournament.status}
      slug={slug}
    >
      <div className="tournament-content">
        <dl className="tw-stats">
          <div>
            <dt>Format</dt>
            <dd>
              {size}
              <small> a side</small>
            </dd>
          </div>
          <div>
            <dt>Match length</dt>
            <dd>
              2 × {half}
              <small> min</small>
            </dd>
          </div>
          <div>
            <dt>Points</dt>
            <dd>
              {data.settings.pointsForWin}
              <small> win · {data.settings.pointsForDraw} draw</small>
            </dd>
          </div>
          <div>
            <dt>Live now</dt>
            <dd className={live.length ? 'is-warn' : undefined}>{live.length}</dd>
          </div>
        </dl>

        <section className="tw-panel">
          <div className="tw-panel__head">
            <div>
              <h2>League table</h2>
              <p>Points, then goal difference, then goals scored.</p>
            </div>
          </div>
          {data.standings.length ? (
            <table className="tw-table fb-table">
              <thead>
                <tr>
                  <th scope="col">#</th>
                  <th scope="col">Team</th>
                  <th scope="col">P</th>
                  <th scope="col">W</th>
                  <th scope="col">D</th>
                  <th scope="col">L</th>
                  <th scope="col">GF</th>
                  <th scope="col">GA</th>
                  <th scope="col">GD</th>
                  <th scope="col">Pts</th>
                </tr>
              </thead>
              <tbody>
                {data.standings.map((row) => (
                  <tr key={row.teamId}>
                    <td data-label="#">{row.rank}</td>
                    <td data-label="Team">
                      <div className="tw-team">
                        {teamBadge(row.team, 'T')}
                        <span className="tw-team__name">{row.team?.name ?? 'Team'}</span>
                      </div>
                    </td>
                    <td data-label="P">{row.played}</td>
                    <td data-label="W">{row.won}</td>
                    <td data-label="D">{row.drawn}</td>
                    <td data-label="L">{row.lost}</td>
                    <td data-label="GF">{row.goalsFor}</td>
                    <td data-label="GA">{row.goalsAgainst}</td>
                    <td data-label="GD">
                      {row.goalDifference > 0 ? `+${row.goalDifference}` : row.goalDifference}
                    </td>
                    <td data-label="Pts">
                      <strong>{row.points}</strong>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="tw-table__empty">The table fills in once teams have fixtures.</p>
          )}
        </section>

        <section className="tw-panel">
          <div className="tw-panel__head">
            <div>
              <h2>Matches</h2>
              <p>Tap a match for the live score, line-ups and key moments.</p>
            </div>
          </div>
          {data.matches.length ? (
            <table className="tw-table">
              <thead>
                <tr>
                  <th scope="col">Match</th>
                  <th scope="col">Score</th>
                  <th scope="col">Status</th>
                  <th scope="col">
                    <span className="ps-visually-hidden">Open</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {data.matches.map((match) => {
                  const home = side(match, 'HOME');
                  const away = side(match, 'AWAY');
                  const started = match.state.phase !== 'PRE_MATCH';
                  const isLive = ['LIVE', 'PAUSED'].includes(match.status);
                  const href = `/tournaments/${encodeURIComponent(slug)}/matches/${match.id}/live`;
                  return (
                    <tr key={match.id}>
                      <td data-label="Match">
                        <div className="fb-fixture">
                          <span>
                            {teamBadge(home, 'H')}
                            <b>{home?.name ?? 'TBD'}</b>
                          </span>
                          <span>
                            {teamBadge(away, 'A')}
                            <b>{away?.name ?? 'TBD'}</b>
                          </span>
                          <small>
                            {match.code}
                            {match.roundLabel ? ` · ${match.roundLabel}` : ''}
                            {!started && match.scheduledAt
                              ? ` · ${new Date(match.scheduledAt).toLocaleString(undefined, {
                                  day: 'numeric',
                                  month: 'short',
                                  hour: '2-digit',
                                  minute: '2-digit',
                                })}`
                              : ''}
                          </small>
                        </div>
                      </td>
                      <td data-label="Score" className="tw-table__num">
                        {started ? (
                          <strong className="fb-score">
                            {match.state.score.HOME} – {match.state.score.AWAY}
                          </strong>
                        ) : (
                          <span className="tw-muted">—</span>
                        )}
                      </td>
                      <td data-label="Status">
                        <span
                          className={`tw-status ${isLive ? 'tw-status--warn' : match.status === 'COMPLETED' ? 'tw-status--ok' : 'tw-status--info'}`}
                        >
                          {isLive
                            ? `Live · ${phaseLabel[match.state.phase] ?? match.state.phase}`
                            : match.status === 'COMPLETED'
                              ? 'Full-time'
                              : (phaseLabel[match.state.phase] ?? match.status)}
                        </span>
                      </td>
                      <td className="tw-table__actions">
                        <a
                          className={`tw-btn tw-btn--sm ${isLive ? 'tw-btn--primary' : 'tw-btn--quiet'}`}
                          href={href}
                        >
                          {isLive ? 'Watch live' : 'Match centre'}
                        </a>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          ) : (
            <p className="tw-table__empty">Fixtures will appear here.</p>
          )}
        </section>

        <div className="fb-leaders">
          <section className="tw-panel">
            <div className="tw-panel__head">
              <div>
                <h2>Top scorers</h2>
              </div>
            </div>
            <ol className="fb-leader-list">
              {data.topScorers.slice(0, 10).map((row) => (
                <li key={row.playerId}>
                  <span>{row.player?.displayName ?? 'Player'}</span>
                  <small>{row.assists ? `${row.assists} assists` : ''}</small>
                  <b>{row.goals}</b>
                </li>
              ))}
              {!data.topScorers.length ? <li className="tw-muted">No goals yet.</li> : null}
            </ol>
          </section>
          <section className="tw-panel">
            <div className="tw-panel__head">
              <div>
                <h2>Clean sheets</h2>
              </div>
            </div>
            <ol className="fb-leader-list">
              {data.cleanSheets.slice(0, 10).map((row) => (
                <li key={row.playerId}>
                  <span>{row.player?.displayName ?? 'Player'}</span>
                  <small />
                  <b>{row.cleanSheets}</b>
                </li>
              ))}
              {!data.cleanSheets.length ? <li className="tw-muted">None yet.</li> : null}
            </ol>
          </section>
          <section className="tw-panel">
            <div className="tw-panel__head">
              <div>
                <h2>Discipline</h2>
              </div>
            </div>
            <ol className="fb-leader-list">
              {(data.discipline ?? []).slice(0, 10).map((row) => (
                <li key={row.playerId}>
                  <span>{row.player?.displayName ?? 'Player'}</span>
                  <small>
                    {row.suspensionMatches ? (
                      <em className="fb-ban">Banned {row.suspensionMatches}</em>
                    ) : null}
                  </small>
                  <b className="fb-cards">
                    {row.yellowCards ? (
                      <i className="fb-card fb-card--y">{row.yellowCards}</i>
                    ) : null}
                    {row.redCards ? <i className="fb-card fb-card--r">{row.redCards}</i> : null}
                  </b>
                </li>
              ))}
              {!data.discipline?.length ? <li className="tw-muted">No cards yet.</li> : null}
            </ol>
          </section>
        </div>
      </div>
    </PublicTournamentShell>
  );
}
