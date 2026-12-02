'use client';

import { Badge, Card, EmptyState, PublicTournamentShell, Skeleton, Table } from '@playsync/ui';
import { useEffect, useState, type ReactNode } from 'react';
import { apiRequest } from '../../../lib/api-client';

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
  return (
    <PublicTournamentShell
      tournament={summary.tournament.name}
      status={summary.tournament.status}
      slug={slug}
    >
      <div className="tournament-content">
        {summary.outcome ? (
          <Card title="Tournament result" description="Confirmed from server-owned match results">
            <p>
              <Badge tone="success">Winner</Badge> {summary.outcome.winnerTeam.name}
              <br />
              Runner-up: {summary.outcome.runnerUpTeam.name}
            </p>
          </Card>
        ) : null}
        <Card title="Standings" description="Points and net run rate are rebuilt from match events">
          {summary.standings.length ? (
            <Table
              caption="Tournament standings"
              columns={[
                { key: 'rank', label: '#' },
                { key: 'team', label: 'Team' },
                { key: 'played', label: 'P' },
                { key: 'won', label: 'W' },
                { key: 'lost', label: 'L' },
                { key: 'tied', label: 'T' },
                { key: 'noResults', label: 'NR' },
                { key: 'nrr', label: 'NRR' },
                { key: 'points', label: 'Pts' },
                { key: 'status', label: 'Status' },
              ]}
              rows={summary.standings.map((row) => ({
                rank: row.rank,
                team: (
                  <a href={`/tournaments/${encodeURIComponent(slug)}/teams/${row.teamId}`}>
                    {row.team.shortName || row.team.name}
                  </a>
                ),
                played: row.played,
                won: row.won,
                lost: row.lost,
                tied: row.tied,
                noResults: row.noResults,
                nrr: decimal(row.netRunRate),
                points: row.points,
                status: row.qualificationStatus,
              }))}
            />
          ) : (
            <EmptyState
              title="No confirmed results"
              description="Standings appear after the organizer confirms a match result."
            />
          )}
        </Card>
        <Leaderboard
          title="Batting leaders"
          slug={slug}
          rows={summary.leaderboards.batting}
          columns={[
            { key: 'runs', label: 'Runs' },
            { key: 'innings', label: 'Inn' },
            { key: 'average', label: 'Avg' },
            { key: 'strikeRate', label: 'SR' },
            { key: 'highest', label: 'HS' },
          ]}
          values={(row) => ({
            runs: row.runs,
            innings: row.innings,
            average: decimal(row.battingAverage),
            strikeRate: decimal(row.battingStrikeRate),
            highest: row.highestScore,
          })}
        />
        <Leaderboard
          title="Bowling leaders"
          slug={slug}
          rows={summary.leaderboards.bowling}
          columns={[
            { key: 'wickets', label: 'Wkts' },
            { key: 'average', label: 'Avg' },
            { key: 'economy', label: 'Econ' },
            { key: 'best', label: 'Best' },
          ]}
          values={(row) => ({
            wickets: row.wickets,
            average: decimal(row.bowlingAverage),
            economy: decimal(row.economy),
            best: `${row.bestBowlingWickets}/${row.bestBowlingRuns}`,
          })}
        />
      </div>
    </PublicTournamentShell>
  );
}

function Leaderboard({
  title,
  slug,
  rows,
  columns,
  values,
}: {
  title: string;
  slug: string;
  rows: PlayerRow[];
  columns: Array<{ key: string; label: string }>;
  values: (row: PlayerRow) => Record<string, ReactNode>;
}) {
  return (
    <Card title={title}>
      <Table
        caption={title}
        columns={[{ key: 'player', label: 'Player' }, { key: 'team', label: 'Team' }, ...columns]}
        rows={rows.map((row) => ({
          player: (
            <a href={`/tournaments/${encodeURIComponent(slug)}/players/${row.playerId}`}>
              {row.player.displayName}
            </a>
          ),
          team: row.team?.shortName || row.team?.name || '—',
          ...values(row),
        }))}
      />
    </Card>
  );
}
