'use client';

import { Card, EmptyState, PublicTournamentShell, Skeleton, Table } from '@playsync/ui';
import { useEffect, useState } from 'react';
import { apiRequest } from '../../../../lib/api-client';

type TeamResponse = {
  tournament: { name: string; status: string };
  standing: {
    rank: number;
    played: number;
    won: number;
    lost: number;
    tied: number;
    noResults: number;
    points: number;
    netRunRate: string | number;
    qualificationStatus: string;
    team: { name: string; shortName: string | null };
  };
  players: Array<{
    playerId: string;
    runs: number;
    wickets: number;
    catches: number;
    player: { displayName: string };
  }>;
  matches: Array<{
    id: string;
    matchId: string;
    outcome: string;
    winnerTeamId: string | null;
    isWalkover: boolean;
    match: {
      code: string;
      name: string | null;
      participants: Array<{ team: { id: string; name: string; shortName: string | null } | null }>;
    };
  }>;
};

export function PublicTeamClient({
  apiUrl,
  slug,
  teamId,
}: {
  apiUrl: string;
  slug: string;
  teamId: string;
}) {
  const [data, setData] = useState<TeamResponse>();
  const [error, setError] = useState('');
  useEffect(() => {
    apiRequest<TeamResponse>(
      apiUrl,
      `/public/tournaments/${encodeURIComponent(slug)}/teams/${teamId}`,
    )
      .then(setData)
      .catch((caught: unknown) =>
        setError(caught instanceof Error ? caught.message : 'Team unavailable.'),
      );
  }, [apiUrl, slug, teamId]);
  if (error)
    return (
      <PublicTournamentShell tournament="Team" slug={slug}>
        <div className="tournament-content">
          <EmptyState title="Team unavailable" description={error} />
        </div>
      </PublicTournamentShell>
    );
  if (!data)
    return (
      <PublicTournamentShell tournament="Team" slug={slug}>
        <div className="tournament-content">
          <Skeleton lines={9} />
        </div>
      </PublicTournamentShell>
    );
  const base = `/tournaments/${encodeURIComponent(slug)}`;
  return (
    <PublicTournamentShell
      tournament={data.standing.team.name}
      status={data.tournament.status}
      slug={slug}
      links={[
        { label: '← Tournament', href: base },
        { label: 'All matches', href: `${base}/fixtures` },
        { label: 'Points table', href: `${base}/standings` },
      ]}
    >
      <div className="tournament-content">
        <Card title={data.standing.team.name} description={data.tournament.name}>
          <p>
            Rank {data.standing.rank} · {data.standing.points} points ·{' '}
            {data.standing.qualificationStatus}
            <br />
            Played {data.standing.played}, won {data.standing.won}, lost {data.standing.lost}, tied{' '}
            {data.standing.tied}, no result {data.standing.noResults}
            <br />
            Net run rate {Number(data.standing.netRunRate).toFixed(2)}
          </p>
        </Card>
        <Card title="Squad statistics">
          <Table
            caption={`${data.standing.team.name} player statistics`}
            columns={[
              { key: 'player', label: 'Player' },
              { key: 'runs', label: 'Runs' },
              { key: 'wickets', label: 'Wickets' },
              { key: 'catches', label: 'Catches' },
            ]}
            rows={data.players.map((row) => ({
              player: (
                <a href={`/tournaments/${encodeURIComponent(slug)}/players/${row.playerId}`}>
                  {row.player.displayName}
                </a>
              ),
              runs: row.runs,
              wickets: row.wickets,
              catches: row.catches,
            }))}
          />
        </Card>
        <Card title="Confirmed results">
          <div className="public-detail-list">
            {data.matches.map((result) => (
              <article key={result.id}>
                <strong>{result.match.name || result.match.code}</strong>
                <p>
                  {result.match.participants
                    .map((participant) => participant.team?.shortName || participant.team?.name)
                    .join(' vs ')}
                </p>
                <small>
                  {result.outcome === 'WIN'
                    ? result.winnerTeamId === teamId
                      ? 'Won'
                      : 'Lost'
                    : result.outcome.replace('_', ' ')}
                  {result.isWalkover ? ' · walkover' : ''}
                </small>{' '}
                <a
                  className="ps-button ps-button--sm ps-button--outline"
                  href={`${base}/matches/${result.matchId}/live`}
                >
                  View scorecard
                </a>
              </article>
            ))}
          </div>
        </Card>
      </div>
    </PublicTournamentShell>
  );
}
