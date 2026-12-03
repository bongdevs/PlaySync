'use client';

import { Card, EmptyState, PublicTournamentShell, Skeleton, StatCard, Table } from '@playsync/ui';
import { useEffect, useState } from 'react';
import { apiRequest } from '../../../../lib/api-client';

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
    player: { displayName: string };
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

const value = (number: string | number | null) =>
  number === null ? '—' : Number(number).toFixed(2);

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
  if (error)
    return (
      <PublicTournamentShell tournament="Player" slug={slug}>
        <div className="tournament-content">
          <EmptyState title="Player unavailable" description={error} />
        </div>
      </PublicTournamentShell>
    );
  if (!data)
    return (
      <PublicTournamentShell tournament="Player" slug={slug}>
        <div className="tournament-content">
          <Skeleton lines={10} />
        </div>
      </PublicTournamentShell>
    );
  const player = data.current;
  const base = `/tournaments/${encodeURIComponent(slug)}`;
  return (
    <PublicTournamentShell
      tournament={player.player.displayName}
      status={data.tournament.status}
      slug={slug}
      links={[
        { label: '← Tournament', href: base },
        ...(player.team
          ? [
              {
                label: player.team.shortName || player.team.name,
                href: `${base}/teams/${player.team.id}`,
              },
            ]
          : []),
        { label: 'Points table', href: `${base}/standings` },
      ]}
    >
      <div className="tournament-content">
        <Card
          title={player.player.displayName}
          description={`${player.team?.name || 'Tournament player'} · ${data.tournament.name}`}
        >
          <div className="stat-grid">
            <StatCard label="Career runs" value={String(data.career.runs)} />
            <StatCard label="Career wickets" value={String(data.career.wickets)} />
            <StatCard label="Matches" value={String(data.career.matches)} />
          </div>
        </Card>
        <Card title="Batting">
          <Table
            caption="Batting statistics"
            columns={[
              { key: 'runs', label: 'Runs' },
              { key: 'innings', label: 'Inn' },
              { key: 'notOuts', label: 'NO' },
              { key: 'highest', label: 'HS' },
              { key: 'average', label: 'Avg' },
              { key: 'strikeRate', label: 'SR' },
              { key: 'fours', label: '4s' },
              { key: 'sixes', label: '6s' },
            ]}
            rows={[
              {
                runs: player.runs,
                innings: player.innings,
                notOuts: player.notOuts,
                highest: player.highestScore,
                average: value(player.battingAverage),
                strikeRate: value(player.battingStrikeRate),
                fours: player.fours,
                sixes: player.sixes,
              },
            ]}
          />
        </Card>
        <Card title="Bowling and fielding">
          <Table
            caption="Bowling and fielding statistics"
            columns={[
              { key: 'wickets', label: 'Wkts' },
              { key: 'average', label: 'Avg' },
              { key: 'economy', label: 'Econ' },
              { key: 'strikeRate', label: 'SR' },
              { key: 'best', label: 'Best' },
              { key: 'maidens', label: 'Mdns' },
              { key: 'catches', label: 'Ct' },
              { key: 'stumpings', label: 'St' },
              { key: 'runOuts', label: 'RO' },
            ]}
            rows={[
              {
                wickets: player.wickets,
                average: value(player.bowlingAverage),
                economy: value(player.economy),
                strikeRate: value(player.bowlingStrikeRate),
                best: `${player.bestBowlingWickets}/${player.bestBowlingRuns}`,
                maidens: player.maidens,
                catches: player.catches,
                stumpings: player.stumpings,
                runOuts: player.runOuts,
              },
            ]}
          />
        </Card>
        <Card title="Tournament history">
          <Table
            caption="Historical tournament statistics"
            columns={[
              { key: 'tournament', label: 'Tournament' },
              { key: 'team', label: 'Team' },
              { key: 'runs', label: 'Runs' },
              { key: 'wickets', label: 'Wickets' },
            ]}
            rows={data.history.map((row) => ({
              tournament: (
                <a href={`/tournaments/${encodeURIComponent(row.tournament.slug)}/standings`}>
                  {row.tournament.name}
                </a>
              ),
              team: row.team?.name || '—',
              runs: row.runs,
              wickets: row.wickets,
            }))}
          />
        </Card>
      </div>
    </PublicTournamentShell>
  );
}
