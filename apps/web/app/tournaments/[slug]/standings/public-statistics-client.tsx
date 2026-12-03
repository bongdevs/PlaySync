'use client';

import { EmptyState, PublicTournamentShell, Skeleton } from '@playsync/ui';
import { useEffect, useState } from 'react';
import { apiRequest } from '../../../lib/api-client';
import { TeamBadge } from '../public-match-list';

type Standing = {
  teamId: string;
  rank: number;
  played: number;
  won: number;
  lost: number;
  tied: number;
  noResults: number;
  points: number;
  netRunRate: string | number;
  qualificationStatus: string;
  team: { id: string; name: string; shortName: string | null };
};
type PlayerRow = {
  playerId: string;
  runs: number;
  innings: number;
  highestScore: number;
  battingAverage: string | number | null;
  battingStrikeRate: string | number;
  wickets: number;
  bowlingAverage: string | number | null;
  economy: string | number;
  bestBowlingWickets: number;
  bestBowlingRuns: number;
  catches: number;
  stumpings: number;
  runOuts: number;
  player: { id: string; displayName: string };
  team: { id: string; name: string; shortName: string | null } | null;
};
type Summary = {
  tournament: { name: string; status: string };
  standings: Standing[];
  leaderboards: { batting: PlayerRow[]; bowling: PlayerRow[]; fielding: PlayerRow[] };
  outcome: {
    winnerTeam: { name: string };
    runnerUpTeam: { name: string };
  } | null;
};

const decimal = (value: string | number | null, fallback = '—') =>
  value === null ? fallback : Number(value).toFixed(2);

export function PublicStatisticsClient({ apiUrl, slug }: { apiUrl: string; slug: string }) {
  const [summary, setSummary] = useState<Summary>();
  const [error, setError] = useState('');
  useEffect(() => {
    apiRequest<Summary>(apiUrl, `/public/tournaments/${encodeURIComponent(slug)}/statistics`)
      .then(setSummary)
      .catch((caught: unknown) =>
        setError(caught instanceof Error ? caught.message : 'Statistics unavailable.'),
      );
  }, [apiUrl, slug]);
  if (error)
    return (
      <PublicTournamentShell tournament="Statistics" slug={slug}>
        <div className="tournament-content">
          <EmptyState title="Statistics unavailable" description={error} />
        </div>
      </PublicTournamentShell>
    );
  if (!summary)
    return (
      <PublicTournamentShell tournament="Statistics" slug={slug}>
        <div className="tournament-content">
          <Skeleton lines={10} />
        </div>
      </PublicTournamentShell>
    );
  const root = `/tournaments/${encodeURIComponent(slug)}`;
  const links = [
    { label: 'Overview', href: root },
    { label: 'Matches', href: `${root}/fixtures` },
    { label: 'Standings & stats', href: `${root}/standings` },
  ];
  return (
    <PublicTournamentShell
      tournament={summary.tournament.name}
      status={summary.tournament.status}
      slug={slug}
      links={links}
    >
      <div className="tournament-content th-content">
        <header className="th-page-head">
          <div>
            <h1>Standings &amp; stats</h1>
            <p>Points table and player leaderboards from confirmed results</p>
          </div>
        </header>
        {summary.outcome ? (
          <section className="th-champion">
            <span aria-hidden="true">🏆</span>
            <div>
              <small>Champions</small>
              <strong>{summary.outcome.winnerTeam.name}</strong>
              <p>Runner-up: {summary.outcome.runnerUpTeam.name}</p>
            </div>
          </section>
        ) : null}
        <section className="th-panel">
          <header>
            <h2>Points table</h2>
          </header>
          {summary.standings.length ? (
            <div className="th-table-wrap">
              <table className="th-table th-table--full">
                <thead>
                  <tr>
                    <th scope="col">#</th>
                    <th scope="col">Team</th>
                    <th scope="col">P</th>
                    <th scope="col">W</th>
                    <th scope="col">L</th>
                    <th scope="col">T</th>
                    <th scope="col">NR</th>
                    <th scope="col">NRR</th>
                    <th scope="col">Pts</th>
                  </tr>
                </thead>
                <tbody>
                  {summary.standings.map((row) => (
                    <tr key={row.teamId}>
                      <td>{row.rank}</td>
                      <td>
                        <a className="th-team-cell" href={`${root}/teams/${row.teamId}`}>
                          <TeamBadge name={row.team.name} size="sm" />
                          <span>
                            {row.team.name}
                            {row.qualificationStatus && row.qualificationStatus !== 'PENDING' ? (
                              <small>
                                {row.qualificationStatus.replaceAll('_', ' ').toLowerCase()}
                              </small>
                            ) : null}
                          </span>
                        </a>
                      </td>
                      <td>{row.played}</td>
                      <td>{row.won}</td>
                      <td>{row.lost}</td>
                      <td>{row.tied}</td>
                      <td>{row.noResults}</td>
                      <td className={Number(row.netRunRate) >= 0 ? 'is-pos' : 'is-neg'}>
                        {Number(row.netRunRate) > 0 ? '+' : ''}
                        {decimal(row.netRunRate)}
                      </td>
                      <td>
                        <strong>{row.points}</strong>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <EmptyState
              title="No confirmed results"
              description="Standings appear after the organizer confirms a match result."
            />
          )}
        </section>
        <div className="th-boards">
          <Leaderboard
            title="Most runs"
            slug={slug}
            rows={summary.leaderboards.batting}
            headline={(row) => `${row.runs}`}
            unit="runs"
            detail={(row) =>
              `${row.innings} inn · Avg ${decimal(row.battingAverage)} · SR ${decimal(row.battingStrikeRate)} · HS ${row.highestScore}`
            }
          />
          <Leaderboard
            title="Most wickets"
            slug={slug}
            rows={summary.leaderboards.bowling.filter((row) => row.wickets > 0)}
            headline={(row) => `${row.wickets}`}
            unit="wkts"
            detail={(row) =>
              `Best ${row.bestBowlingWickets}/${row.bestBowlingRuns} · Econ ${decimal(row.economy)} · Avg ${decimal(row.bowlingAverage)}`
            }
          />
          <Leaderboard
            title="Fielding"
            slug={slug}
            rows={summary.leaderboards.fielding.filter(
              (row) => row.catches + row.stumpings + row.runOuts > 0,
            )}
            headline={(row) => `${row.catches + row.stumpings + row.runOuts}`}
            unit="dismissals"
            detail={(row) => `${row.catches} ct · ${row.stumpings} st · ${row.runOuts} ro`}
          />
        </div>
      </div>
    </PublicTournamentShell>
  );
}

function Leaderboard({
  title,
  slug,
  rows,
  headline,
  unit,
  detail,
}: {
  title: string;
  slug: string;
  rows: PlayerRow[];
  headline: (row: PlayerRow) => string;
  unit: string;
  detail: (row: PlayerRow) => string;
}) {
  const [leader, ...rest] = rows.slice(0, 6);
  const href = (row: PlayerRow) =>
    `/tournaments/${encodeURIComponent(slug)}/players/${row.playerId}`;
  return (
    <section className="th-panel th-board">
      <header>
        <h2>{title}</h2>
      </header>
      {leader ? (
        <>
          <a className="th-board__leader" href={href(leader)}>
            <span className="th-board__rank">1</span>
            <div>
              <strong>{leader.player.displayName}</strong>
              <small>
                {leader.team?.shortName || leader.team?.name || ''} · {detail(leader)}
              </small>
            </div>
            <b>
              {headline(leader)}
              <small>{unit}</small>
            </b>
          </a>
          <ol className="th-board__list" start={2}>
            {rest.map((row) => (
              <li key={row.playerId}>
                <a href={href(row)}>
                  <span>
                    {row.player.displayName}
                    <small>{row.team?.shortName || row.team?.name || ''}</small>
                  </span>
                  <b>{headline(row)}</b>
                </a>
              </li>
            ))}
          </ol>
        </>
      ) : (
        <p className="th-empty">No figures yet.</p>
      )}
    </section>
  );
}
