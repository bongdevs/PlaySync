'use client';

import { Badge, Card, EmptyState, PublicTournamentShell, Skeleton, StatCard } from '@playsync/ui';
import { useEffect, useState } from 'react';
import { apiRequest } from '../../../lib/api-client';

type Summary = {
  tournament: { name: string; status: string };
  settings: {
    regulationMinutes: number;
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
    team: { name: string; shortName?: string } | null;
  }>;
  topScorers: Array<{
    playerId: string;
    goals: number;
    assists: number;
    player: { displayName: string } | null;
  }>;
  cleanSheets: Array<{
    playerId: string;
    cleanSheets: number;
    player: { displayName: string } | null;
  }>;
  matches: Array<{
    id: string;
    code: string;
    status: string;
    participants: Array<{ side: string; team: { name: string } | null }>;
    state: {
      score: Record<'HOME' | 'AWAY', number>;
      phase: string;
      clock: string;
      result?: { winner?: string; draw: boolean };
    };
  }>;
};

export function PublicFootballClient({ apiUrl, slug }: { apiUrl: string; slug: string }) {
  const [data, setData] = useState<Summary>();
  const [error, setError] = useState('');
  useEffect(() => {
    apiRequest<Summary>(apiUrl, `/public/tournaments/${encodeURIComponent(slug)}/football`)
      .then(setData)
      .catch((caught: unknown) =>
        setError(caught instanceof Error ? caught.message : 'Football table unavailable.'),
      );
  }, [apiUrl, slug]);
  if (error)
    return (
      <PublicTournamentShell tournament="Football">
        <div className="tournament-content">
          <EmptyState title="Football table unavailable" description={error} />
        </div>
      </PublicTournamentShell>
    );
  if (!data)
    return (
      <PublicTournamentShell tournament="Football">
        <div className="tournament-content">
          <Skeleton lines={10} />
        </div>
      </PublicTournamentShell>
    );
  return (
    <PublicTournamentShell
      tournament={data.tournament.name}
      status={data.tournament.status}
      slug={slug}
    >
      <div className="tournament-content">
        <section className="stat-grid">
          <StatCard label="Regulation" value={`${data.settings.regulationMinutes} min`} />
          <StatCard label="Substitutions" value={String(data.settings.substitutionLimit)} />
          <StatCard
            label="Win / draw"
            value={`${data.settings.pointsForWin} / ${data.settings.pointsForDraw} pts`}
          />
        </section>
        <Card title="Points table" description="Ranked from server-derived completed match events">
          <div className="statistics-table-wrap">
            <table className="statistics-table">
              <thead>
                <tr>
                  <th>#</th>
                  <th>Team</th>
                  <th>P</th>
                  <th>W</th>
                  <th>D</th>
                  <th>L</th>
                  <th>GF</th>
                  <th>GA</th>
                  <th>GD</th>
                  <th>Pts</th>
                </tr>
              </thead>
              <tbody>
                {data.standings.map((row) => (
                  <tr key={row.teamId}>
                    <td>{row.rank}</td>
                    <td>{row.team?.name ?? row.teamId}</td>
                    <td>{row.played}</td>
                    <td>{row.won}</td>
                    <td>{row.drawn}</td>
                    <td>{row.lost}</td>
                    <td>{row.goalsFor}</td>
                    <td>{row.goalsAgainst}</td>
                    <td>
                      {row.goalDifference > 0 ? `+${row.goalDifference}` : row.goalDifference}
                    </td>
                    <td>
                      <strong>{row.points}</strong>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
        <div className="public-grid public-grid--two">
          <Card title="Top scorers">
            <ol>
              {data.topScorers.slice(0, 10).map((row) => (
                <li key={row.playerId}>
                  {row.player?.displayName ?? row.playerId} · {row.goals} goals · {row.assists}{' '}
                  assists
                </li>
              ))}
            </ol>
          </Card>
          <Card title="Clean sheets">
            <ol>
              {data.cleanSheets.slice(0, 10).map((row) => (
                <li key={row.playerId}>
                  {row.player?.displayName ?? row.playerId} · {row.cleanSheets}
                </li>
              ))}
            </ol>
          </Card>
        </div>
        <Card
          title="Matches"
          description="Open a live page for realtime clock, lineups, timeline, and result."
        >
          <div className="fixture-list">
            {data.matches.map((match) => (
              <a
                className="fixture-row"
                href={`/tournaments/${encodeURIComponent(slug)}/matches/${match.id}/live`}
                key={match.id}
              >
                <span>{match.code}</span>
                <strong>
                  {match.participants.find((entry) => entry.side === 'HOME')?.team?.name ?? 'Home'}{' '}
                  {match.state.score.HOME}–{match.state.score.AWAY}{' '}
                  {match.participants.find((entry) => entry.side === 'AWAY')?.team?.name ?? 'Away'}
                </strong>
                <Badge tone={match.status === 'LIVE' ? 'success' : 'neutral'}>
                  {match.state.phase.replaceAll('_', ' ')}
                </Badge>
              </a>
            ))}
          </div>
        </Card>
      </div>
    </PublicTournamentShell>
  );
}
