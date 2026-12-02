'use client';

import {
  Badge,
  Button,
  Card,
  EmptyState,
  Input,
  OrganizerDashboardShell,
  Skeleton,
} from '@playsync/ui';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { apiRequest } from '../../../../lib/api-client';

type Summary = {
  tournament: { name: string; slug: string; status: string };
  settings: {
    regulationMinutes: number;
    halfMinutes: number;
    extraTimeEnabled: boolean;
    extraTimeMinutes: number;
    penaltyShootoutEnabled: boolean;
    substitutionLimit: number;
    squadLimit: number;
    pointsForWin: number;
    pointsForDraw: number;
    pointsForLoss: number;
    yellowCardsForSuspension: number;
    redCardSuspensionMatches: number;
    rankingRules: string[];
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
    team: { name: string } | null;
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
    state: { phase: string; score: Record<'HOME' | 'AWAY', number>; clock: string };
  }>;
};
type Me = { activeOrganizationId: string | null };

export function FootballAdminClient({
  apiUrl,
  tournamentId,
}: {
  apiUrl: string;
  tournamentId: string;
}) {
  const [organizationId, setOrganizationId] = useState('');
  const [data, setData] = useState<Summary>();
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const load = useCallback(async () => {
    try {
      const me = await apiRequest<Me>(apiUrl, '/auth/me');
      if (!me.activeOrganizationId) throw new Error('Choose an organization first.');
      setOrganizationId(me.activeOrganizationId);
      setData(
        await apiRequest<Summary>(
          apiUrl,
          `/organizations/${me.activeOrganizationId}/tournaments/${tournamentId}/football`,
        ),
      );
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Football configuration unavailable.');
    }
  }, [apiUrl, tournamentId]);
  useEffect(() => {
    void load();
  }, [load]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!data) return;
    const form = new FormData(event.currentTarget);
    const number = (name: string) => Number(form.get(name));
    try {
      await apiRequest(
        apiUrl,
        `/organizations/${organizationId}/tournaments/${tournamentId}/football/settings`,
        {
          method: 'PATCH',
          body: JSON.stringify({
            regulationMinutes: number('regulationMinutes'),
            halfMinutes: number('halfMinutes'),
            extraTimeEnabled: form.get('extraTimeEnabled') === 'on',
            extraTimeMinutes: number('extraTimeMinutes'),
            penaltyShootoutEnabled: form.get('penaltyShootoutEnabled') === 'on',
            substitutionLimit: number('substitutionLimit'),
            squadLimit: number('squadLimit'),
            pointsForWin: number('pointsForWin'),
            pointsForDraw: number('pointsForDraw'),
            pointsForLoss: number('pointsForLoss'),
            yellowCardsForSuspension: number('yellowCardsForSuspension'),
            redCardSuspensionMatches: number('redCardSuspensionMatches'),
            rankingRules: data.settings.rankingRules,
          }),
        },
      );
      setMessage('Football settings saved.');
      await load();
    } catch (caught) {
      setMessage(caught instanceof Error ? caught.message : 'Settings were not saved.');
    }
  }

  if (error)
    return (
      <OrganizerDashboardShell>
        <EmptyState title="Football unavailable" description={error} />
      </OrganizerDashboardShell>
    );
  if (!data)
    return (
      <OrganizerDashboardShell>
        <Skeleton lines={10} />
      </OrganizerDashboardShell>
    );
  return (
    <OrganizerDashboardShell>
      <div className="dashboard-intro">
        <div>
          <Badge tone="brand">FOOTBALL</Badge>
          <h2>{data.tournament.name}</h2>
          <p>Settings, match control references, and server-derived tables.</p>
        </div>
      </div>
      <Card
        title="Football settings"
        description="Stored as validated tournament rules and used by server projections."
      >
        <form className="form-grid" onSubmit={(event) => void save(event)}>
          {(
            [
              'regulationMinutes',
              'halfMinutes',
              'extraTimeMinutes',
              'substitutionLimit',
              'squadLimit',
              'pointsForWin',
              'pointsForDraw',
              'pointsForLoss',
              'yellowCardsForSuspension',
              'redCardSuspensionMatches',
            ] as const
          ).map((name) => (
            <Input
              key={name}
              name={name}
              label={name.replaceAll(/([A-Z])/g, ' $1')}
              type="number"
              defaultValue={String(data.settings[name])}
              required
            />
          ))}
          <label>
            <input
              name="extraTimeEnabled"
              type="checkbox"
              defaultChecked={data.settings.extraTimeEnabled}
            />{' '}
            Extra time enabled
          </label>
          <label>
            <input
              name="penaltyShootoutEnabled"
              type="checkbox"
              defaultChecked={data.settings.penaltyShootoutEnabled}
            />{' '}
            Penalty shootout enabled
          </label>
          <Button type="submit">Save football settings</Button>
        </form>
        <p aria-live="polite">{message}</p>
      </Card>
      <Card title="Points table">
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
                  <td>{row.goalDifference}</td>
                  <td>{row.points}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
      <Card
        title="Scorer match IDs"
        description="Open localhost:3001, select Football, and load one of these real fixtures."
      >
        <ul>
          {data.matches.map((match) => (
            <li key={match.id}>
              <code>{match.id}</code> · {match.code} · {match.state.score.HOME}–
              {match.state.score.AWAY} ·{' '}
              <Badge tone={match.status === 'LIVE' ? 'success' : 'neutral'}>
                {match.state.phase}
              </Badge>
            </li>
          ))}
        </ul>
      </Card>
      <div className="public-grid public-grid--two">
        <Card title="Top scorers">
          <ol>
            {data.topScorers.map((row) => (
              <li key={row.playerId}>
                {row.player?.displayName ?? row.playerId} · {row.goals} goals
              </li>
            ))}
          </ol>
        </Card>
        <Card title="Clean sheets">
          <ol>
            {data.cleanSheets.map((row) => (
              <li key={row.playerId}>
                {row.player?.displayName ?? row.playerId} · {row.cleanSheets}
              </li>
            ))}
          </ol>
        </Card>
      </div>
    </OrganizerDashboardShell>
  );
}
