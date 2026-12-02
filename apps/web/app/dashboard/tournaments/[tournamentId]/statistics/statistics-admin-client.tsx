'use client';

import {
  Badge,
  Breadcrumb,
  Button,
  Card,
  Input,
  OrganizerDashboardShell,
  Select,
  Skeleton,
  Table,
} from '@playsync/ui';
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { apiRequest } from '../../../../lib/api-client';
import type { CurrentUser } from '../../types';

type Fixture = {
  id: string;
  code: string;
  name: string | null;
  status: string;
  participants: Array<{
    teamId: string | null;
    team: { name: string; shortName: string | null } | null;
  }>;
};
type Summary = {
  tournament: { name: string; slug: string; status: string };
  config: {
    pointsForWin: number;
    pointsForTie: number;
    pointsForNoResult: number;
    pointsForLoss: number;
    walkoverWinPoints: number;
    walkoverLossPoints: number;
    walkoverCountsAsPlayed: boolean;
    qualificationPlaces: number;
    rankingPriority: string[];
  };
  standings: Array<{
    rank: number;
    team: { name: string };
    played: number;
    won: number;
    lost: number;
    tied: number;
    noResults: number;
    points: number;
    netRunRate: string | number;
  }>;
  results: Array<{
    matchId: string;
    outcome: string;
    winnerTeam: { name: string } | null;
    playerOfMatch: { displayName: string } | null;
  }>;
  roster: Array<{ teamId: string; player: { id: string; displayName: string } }>;
  outcome: {
    winnerTeam: { name: string };
    runnerUpTeam: { name: string };
  } | null;
};

export function StatisticsAdminClient({
  apiUrl,
  tournamentId,
}: {
  apiUrl: string;
  tournamentId: string;
}) {
  const [user, setUser] = useState<CurrentUser>();
  const [summary, setSummary] = useState<Summary>();
  const [fixtures, setFixtures] = useState<Fixture[]>([]);
  const [playerOfMatch, setPlayerOfMatch] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const me = await apiRequest<CurrentUser>(apiUrl, '/auth/me');
    if (!me.activeOrganizationId) throw new Error('Choose an organization first.');
    const base = `/organizations/${me.activeOrganizationId}/tournaments/${tournamentId}`;
    const [statistics, matches] = await Promise.all([
      apiRequest<Summary>(apiUrl, `${base}/statistics`),
      apiRequest<{ items: Fixture[] }>(apiUrl, `${base}/matches?pageSize=100`),
    ]);
    setUser(me);
    setSummary(statistics);
    setFixtures(matches.items);
  }, [apiUrl, tournamentId]);

  useEffect(() => {
    load().catch((caught: unknown) =>
      setError(caught instanceof Error ? caught.message : 'Statistics could not be loaded.'),
    );
  }, [load]);

  const base = user?.activeOrganizationId
    ? `/organizations/${user.activeOrganizationId}/tournaments/${tournamentId}/statistics`
    : '';
  const activeRoles =
    user?.memberships.find((membership) => membership.id === user.activeOrganizationId)?.roles ??
    [];
  const canRebuild = activeRoles.some((role) => role === 'OWNER' || role === 'ADMIN');
  const confirmed = useMemo(
    () => new Map(summary?.results.map((result) => [result.matchId, result]) ?? []),
    [summary],
  );

  async function action(work: () => Promise<unknown>, message: string) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await work();
      setNotice(message);
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The action failed.');
    } finally {
      setBusy(false);
    }
  }

  async function configure(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!summary) return;
    const form = new FormData(event.currentTarget);
    const number = (key: string) => Number(form.get(key));
    await action(
      () =>
        apiRequest(apiUrl, `${base}/configuration`, {
          method: 'PATCH',
          body: JSON.stringify({
            pointsForWin: number('pointsForWin'),
            pointsForTie: number('pointsForTie'),
            pointsForNoResult: number('pointsForNoResult'),
            pointsForLoss: number('pointsForLoss'),
            walkoverWinPoints: number('walkoverWinPoints'),
            walkoverLossPoints: number('walkoverLossPoints'),
            qualificationPlaces: number('qualificationPlaces'),
            walkoverCountsAsPlayed: form.get('walkoverCountsAsPlayed') === 'true',
            rankingPriority: summary.config.rankingPriority,
          }),
        }),
      'Standings configuration saved and projections rebuilt.',
    );
  }

  if (!summary || !user)
    return (
      <OrganizerDashboardShell>
        {error ? (
          <p className="form-notice form-notice--error">{error}</p>
        ) : (
          <Skeleton lines={10} />
        )}
      </OrganizerDashboardShell>
    );

  return (
    <OrganizerDashboardShell>
      <Breadcrumb
        items={[
          { label: 'Workspace', href: '/dashboard' },
          { label: 'Tournaments', href: '/dashboard/tournaments' },
          { label: summary.tournament.name, href: `/dashboard/tournaments/${tournamentId}` },
          { label: 'Statistics' },
        ]}
      />
      <div className="dashboard-intro">
        <div>
          <Badge tone="brand">CRICKET</Badge>
          <h2>Standings &amp; statistics</h2>
          <p>All totals are rebuilt from confirmed match events.</p>
        </div>
        <Button
          variant="outline"
          onClick={() =>
            window.open(`/tournaments/${encodeURIComponent(summary.tournament.slug)}/standings`)
          }
        >
          Public standings
        </Button>
      </div>
      {error ? <p className="form-notice form-notice--error">{error}</p> : null}
      {notice ? <p className="form-notice form-notice--success">{notice}</p> : null}

      <Card title="Points and ranking configuration">
        <form
          className="settings-form"
          onSubmit={(event) => {
            void configure(event);
          }}
        >
          <div className="form-grid">
            <Input
              name="pointsForWin"
              label="Win points"
              type="number"
              defaultValue={summary.config.pointsForWin}
            />
            <Input
              name="pointsForTie"
              label="Tie points"
              type="number"
              defaultValue={summary.config.pointsForTie}
            />
            <Input
              name="pointsForNoResult"
              label="No-result points"
              type="number"
              defaultValue={summary.config.pointsForNoResult}
            />
            <Input
              name="pointsForLoss"
              label="Loss points"
              type="number"
              defaultValue={summary.config.pointsForLoss}
            />
            <Input
              name="walkoverWinPoints"
              label="Walkover win points"
              type="number"
              defaultValue={summary.config.walkoverWinPoints}
            />
            <Input
              name="walkoverLossPoints"
              label="Walkover loss points"
              type="number"
              defaultValue={summary.config.walkoverLossPoints}
            />
            <Input
              name="qualificationPlaces"
              label="Qualification places"
              type="number"
              min={0}
              defaultValue={summary.config.qualificationPlaces}
            />
            <Select
              name="walkoverCountsAsPlayed"
              label="Walkover counts as played"
              defaultValue={String(summary.config.walkoverCountsAsPlayed)}
              options={[
                { value: 'true', label: 'Yes' },
                { value: 'false', label: 'No' },
              ]}
            />
          </div>
          <p>Ranking priority: {summary.config.rankingPriority.join(' → ')}</p>
          <Button type="submit" disabled={busy}>
            Save configuration
          </Button>
        </form>
      </Card>

      <Card
        title="Match result confirmation"
        description="Scores are derived by the API; no total can be submitted here."
      >
        <div className="public-detail-list">
          {fixtures.map((fixture) => {
            const result = confirmed.get(fixture.id);
            const participantTeams = new Set(
              fixture.participants.flatMap((participant) =>
                participant.teamId ? [participant.teamId] : [],
              ),
            );
            const players = summary.roster.filter((item) => participantTeams.has(item.teamId));
            return (
              <article key={fixture.id}>
                <strong>
                  {fixture.code} ·{' '}
                  {fixture.participants
                    .map((item) => item.team?.shortName || item.team?.name || 'TBD')
                    .join(' vs ')}
                </strong>
                {result ? (
                  <p>
                    Confirmed: {result.outcome}
                    {result.winnerTeam ? ` · ${result.winnerTeam.name}` : ''}
                    {result.playerOfMatch ? ` · POTM ${result.playerOfMatch.displayName}` : ''}
                  </p>
                ) : (
                  <div className="component-row">
                    <Select
                      label="Player of the match"
                      value={playerOfMatch[fixture.id] ?? ''}
                      onChange={(event) =>
                        setPlayerOfMatch((current) => ({
                          ...current,
                          [fixture.id]: event.target.value,
                        }))
                      }
                      options={[
                        { value: '', label: 'Not selected' },
                        ...players.map((item) => ({
                          value: item.player.id,
                          label: item.player.displayName,
                        })),
                      ]}
                    />
                    <Button
                      disabled={busy}
                      onClick={() => {
                        void action(
                          () =>
                            apiRequest(apiUrl, `${base}/matches/${fixture.id}/confirm`, {
                              method: 'POST',
                              body: JSON.stringify({
                                playerOfMatchId: playerOfMatch[fixture.id] || null,
                              }),
                            }),
                          'Match result confirmed and projections rebuilt.',
                        );
                      }}
                    >
                      Confirm server result
                    </Button>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      </Card>

      <Card title="Current standings">
        <Table
          caption="Current tournament standings"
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
          ]}
          rows={summary.standings.map((row) => ({
            rank: row.rank,
            team: row.team.name,
            played: row.played,
            won: row.won,
            lost: row.lost,
            tied: row.tied,
            noResults: row.noResults,
            nrr: Number(row.netRunRate).toFixed(2),
            points: row.points,
          }))}
        />
      </Card>

      <Card
        title="Administrative tools"
        description="Rebuild reads immutable source events and replaces projections atomically."
      >
        <div className="component-row">
          {canRebuild ? (
            <Button
              variant="outline"
              disabled={busy}
              onClick={() => {
                void action(
                  () => apiRequest(apiUrl, `${base}/rebuild`, { method: 'POST', body: '{}' }),
                  'Statistics rebuilt from source events.',
                );
              }}
            >
              Rebuild projections
            </Button>
          ) : null}
          <Button variant="outline" onClick={() => window.open(`${apiUrl}${base}/export.csv`)}>
            Export CSV
          </Button>
          <Button
            disabled={busy || Boolean(summary.outcome)}
            onClick={() => {
              void action(
                () => apiRequest(apiUrl, `${base}/complete`, { method: 'POST', body: '{}' }),
                'Tournament completed with a derived winner and runner-up.',
              );
            }}
          >
            {summary.outcome ? 'Tournament completed' : 'Complete tournament'}
          </Button>
        </div>
      </Card>
    </OrganizerDashboardShell>
  );
}
