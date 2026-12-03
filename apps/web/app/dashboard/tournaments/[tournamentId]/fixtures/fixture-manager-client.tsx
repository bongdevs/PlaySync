'use client';

import {
  Badge,
  Breadcrumb,
  Button,
  Card,
  EmptyState,
  Input,
  Modal,
  OrganizerDashboardShell,
  Select,
  Skeleton,
  useToast,
  ToastProvider,
} from '@playsync/ui';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { apiRequest } from '../../../../lib/api-client';
import type { CurrentUser } from '../../types';

type Team = { id: string; name: string };
type Venue = { id: string; name: string };
type Official = { id: string; displayName: string; type: string };
type Match = {
  id: string;
  code: string;
  name: string | null;
  roundLabel: string | null;
  scheduledAt: string | null;
  status: string;
  visibility: string;
  postponedReason: string | null;
  cancelledReason: string | null;
  venue: Venue | null;
  sport: { code: string };
  participants: Array<{ side: string; team: Team | null }>;
  assignments: Array<{ type: string; official: Official }>;
  resultSummary: {
    homeScore: string | null;
    awayScore: string | null;
    winnerName: string | null;
    playerOfMatchName: string | null;
    outcome: string | null;
    scoreDetail: string | null;
  } | null;
};
type ScheduleConfig = { startAt: string | null; intervalMinutes: number; venueIds: string[] };
type FixtureTab = 'create' | 'generate' | 'matches';

const fixtureTabs: Array<{ value: FixtureTab; label: string }> = [
  { value: 'create', label: 'Create one match' },
  { value: 'generate', label: 'Generate fixtures' },
  { value: 'matches', label: 'Matches' },
];
const editableMatchStatuses = [
  'DRAFT',
  'SCHEDULED',
  'READY',
  'POSTPONED',
  'ABANDONED',
  'CANCELLED',
];

const formatOptions = [
  'SINGLE_MATCH',
  'CUSTOM_SERIES',
  'SINGLE_ROUND_ROBIN',
  'DOUBLE_ROUND_ROBIN',
  'SINGLE_ELIMINATION',
  'GROUPS_KNOCKOUT',
].map((value) => ({ value, label: value.replaceAll('_', ' ') }));

function formString(data: FormData, key: string): string {
  const value = data.get(key);
  return typeof value === 'string' ? value : '';
}

function localDateTime(value: string | null) {
  if (!value) return '';
  const date = new Date(value);
  const offset = date.getTimezoneOffset() * 60_000;
  return new Date(date.getTime() - offset).toISOString().slice(0, 16);
}

function statusTone(status: string): 'live' | 'success' | 'warning' | 'neutral' {
  if (status === 'LIVE') return 'live';
  if (['COMPLETED', 'FINAL'].includes(status)) return 'success';
  if (['POSTPONED', 'ABANDONED', 'CANCELLED'].includes(status)) return 'warning';
  return 'neutral';
}

export function FixtureManagerClient({
  apiUrl,
  scorerUrl,
  tournamentId,
}: {
  apiUrl: string;
  scorerUrl: string;
  tournamentId: string;
}) {
  const [organizationId, setOrganizationId] = useState('');
  const [matches, setMatches] = useState<Match[]>([]);
  const [teams, setTeams] = useState<Team[]>([]);
  const [venues, setVenues] = useState<Venue[]>([]);
  const [officials, setOfficials] = useState<Official[]>([]);
  const [selectedTeams, setSelectedTeams] = useState<string[]>([]);
  const [scheduleConfig, setScheduleConfig] = useState<ScheduleConfig>({
    startAt: null,
    intervalMinutes: 120,
    venueIds: [],
  });
  const [editingMatch, setEditingMatch] = useState<Match | null>(null);
  const [editingStatus, setEditingStatus] = useState('DRAFT');
  const [scheduleVenueIds, setScheduleVenueIds] = useState<string[]>([]);
  const [activeFixtureTab, setActiveFixtureTab] = useState<FixtureTab>('matches');
  // Create-one-match form, controlled so mistakes show while choosing.
  const [homeTeamId, setHomeTeamId] = useState('');
  const [awayTeamId, setAwayTeamId] = useState('');
  const [matchCode, setMatchCode] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const { push } = useToast();
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const me = await apiRequest<CurrentUser>(apiUrl, '/auth/me');
      if (!me.activeOrganizationId) throw new Error('Choose an organization first.');
      const base = `/organizations/${me.activeOrganizationId}`;
      const [matchData, teamData, venueData, officialData, registrationData] = await Promise.all([
        apiRequest<{ items?: Match[]; scheduleConfig?: ScheduleConfig } | Match[]>(
          apiUrl,
          `${base}/tournaments/${tournamentId}/matches?pageSize=100`,
        ),
        apiRequest<{ items: Team[] }>(apiUrl, `${base}/teams?pageSize=100`),
        apiRequest<{ items: Venue[] }>(apiUrl, `${base}/venues?pageSize=100`),
        apiRequest<{ items: Official[] }>(apiUrl, `${base}/officials?pageSize=100`),
        apiRequest<Array<{ status: string; team: { id: string } }>>(
          apiUrl,
          `${base}/tournaments/${tournamentId}/registrations`,
        ).catch(() => null),
      ]);
      setOrganizationId(me.activeOrganizationId);
      // API may return either `{ items: Match[] }` or `Match[]` depending on callsite/version.
      // Normalize both forms to an array of matches.
      // eslint-disable-next-line @typescript-eslint/ban-ts-comment
      // @ts-ignore
      const items: Match[] = Array.isArray(matchData) ? matchData : (matchData.items ?? []);
      setMatches(items);
      if (!Array.isArray(matchData) && matchData.scheduleConfig) {
        setScheduleConfig(matchData.scheduleConfig);
        setScheduleVenueIds(matchData.scheduleConfig.venueIds);
      }
      setNotice(`Loaded ${items.length} matches.`);
      const registered = registrationData
        ? new Set(
            registrationData
              .filter((entry) => ['PENDING', 'APPROVED'].includes(entry.status))
              .map((entry) => entry.team.id),
          )
        : null;
      setTeams(
        registered ? teamData.items.filter((team) => registered.has(team.id)) : teamData.items,
      );
      setVenues(venueData.items);
      setOfficials(officialData.items);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Fixtures could not be loaded.');
    } finally {
      setLoading(false);
    }
  }, [apiUrl, tournamentId]);

  useEffect(() => void load(), [load]);

  async function action(work: () => Promise<unknown>, success: string) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await work();
      setNotice(success);
      push({ title: success, tone: 'success' });
      await load();
      return true;
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : 'The fixture action failed.';
      setError(message);
      push({ title: 'Action failed', description: message, tone: 'danger' });
      return false;
    } finally {
      setBusy(false);
    }
  }

  const matchBase = `/organizations/${organizationId}/tournaments/${tournamentId}/matches`;
  const usedCodes = new Set(matches.map((match) => match.code.trim().toUpperCase()));
  let nextNumber = matches.length + 1;
  while (usedCodes.has(`M${nextNumber}`)) nextNumber += 1;
  const suggestedCode = `M${nextNumber}`;
  const codeValue = matchCode || suggestedCode;
  const codeTaken = usedCodes.has(codeValue.trim().toUpperCase());
  const home = homeTeamId || teams[0]?.id || '';
  const away = awayTeamId || teams.find((team) => team.id !== home)?.id || '';
  const sameTeams = Boolean(home) && home === away;
  const earlierMeeting = matches.find((match) => {
    const ids = match.participants.map((participant) => participant.team?.id);
    return ids.includes(home) && ids.includes(away) && home !== away;
  });
  if (loading)
    return (
      <ToastProvider>
        <OrganizerDashboardShell title="Fixture manager">
          <Skeleton lines={8} />
        </OrganizerDashboardShell>
      </ToastProvider>
    );

  return (
    <ToastProvider>
      <OrganizerDashboardShell title="Fixture manager">
        <Breadcrumb
          items={[
            { label: 'Workspace', href: '/dashboard' },
            { label: 'Tournaments', href: '/dashboard/tournaments' },
            { label: 'Tournament', href: `/dashboard/tournaments/${tournamentId}` },
            { label: 'Fixtures' },
          ]}
        />
        <section className="management-hero management-hero--fixtures">
          <div>
            <Badge tone="brand">Match operations</Badge>
            <h1>Build the schedule. Assign the crew. Run the competition.</h1>
            <p>Create matches manually or generate a complete format from your registered teams.</p>
          </div>
          <div className="management-hero__actions">
            <a
              className="ps-button ps-button--outline ps-button--md"
              href={`/dashboard/tournaments/${tournamentId}/settings`}
            >
              Tournament settings
            </a>
            <a
              className="ps-button ps-button--outline ps-button--md"
              href={`/dashboard/tournaments/${tournamentId}/resources`}
            >
              Venues &amp; officials
            </a>
          </div>
          <dl className="management-summary">
            <div>
              <dt>Matches</dt>
              <dd>{matches.length}</dd>
            </div>
            <div>
              <dt>Scheduled</dt>
              <dd>
                {matches.filter(({ status }) => ['SCHEDULED', 'READY'].includes(status)).length}
              </dd>
            </div>
            <div>
              <dt>Live</dt>
              <dd>{matches.filter(({ status }) => status === 'LIVE').length}</dd>
            </div>
            <div>
              <dt>Officials</dt>
              <dd>{officials.length}</dd>
            </div>
          </dl>
        </section>
        {error ? (
          <p className="form-notice form-notice--error" role="alert">
            {error}
          </p>
        ) : null}
        {notice ? (
          <p className="form-notice form-notice--success" role="status">
            {notice}
          </p>
        ) : null}

        <div className="fixture-workspace-tabs" role="tablist" aria-label="Fixture workspace">
          {fixtureTabs.map((tab, index) => (
            <button
              key={tab.value}
              id={`fixture-tab-${tab.value}`}
              type="button"
              role="tab"
              aria-selected={activeFixtureTab === tab.value}
              aria-controls={`fixture-panel-${tab.value}`}
              tabIndex={activeFixtureTab === tab.value ? 0 : -1}
              onClick={() => setActiveFixtureTab(tab.value)}
              onKeyDown={(event) => {
                if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
                event.preventDefault();
                const offset = event.key === 'ArrowRight' ? 1 : -1;
                const next =
                  fixtureTabs[(index + offset + fixtureTabs.length) % fixtureTabs.length];
                if (!next) return;
                setActiveFixtureTab(next.value);
                document.getElementById(`fixture-tab-${next.value}`)?.focus();
              }}
            >
              <span>{index + 1}</span>
              {tab.label}
              {tab.value === 'matches' ? <strong>{matches.length}</strong> : null}
            </button>
          ))}
        </div>

        <div
          id="fixture-panel-create"
          className="fixture-tab-panel"
          role="tabpanel"
          aria-labelledby="fixture-tab-create"
          hidden={activeFixtureTab !== 'create'}
        >
          <Card
            className="fixture-action-card"
            title="Create one match"
            description="The API checks team, venue, and scheduling conflicts."
          >
            <form
              className="ps-form-stack"
              onSubmit={(event: FormEvent<HTMLFormElement>) => {
                event.preventDefault();
                const data = new FormData(event.currentTarget);
                const scheduledAt = formString(data, 'scheduledAt');
                void action(
                  () =>
                    apiRequest(apiUrl, matchBase, {
                      method: 'POST',
                      body: JSON.stringify({
                        code: codeValue.trim(),
                        name: data.get('name') || null,
                        roundLabel: data.get('roundLabel') || null,
                        homeTeamId: data.get('homeTeamId'),
                        awayTeamId: data.get('awayTeamId'),
                        venueId: data.get('venueId') || null,
                        scheduledAt: scheduledAt ? new Date(scheduledAt).toISOString() : null,
                        visibility: data.get('visibility'),
                      }),
                    }),
                  'Match created.',
                ).then((created) => {
                  if (created) setMatchCode('');
                });
              }}
            >
              {teams.length < 2 ? (
                <p className="form-notice form-notice--error">
                  Add at least two teams to this tournament before creating a match.{' '}
                  <a href={`/dashboard/tournaments/${tournamentId}/teams`}>Add teams</a>
                </p>
              ) : null}
              <div className="compact-field-row">
                <Select
                  name="homeTeamId"
                  label="Home team"
                  value={home}
                  onChange={(event) => setHomeTeamId(event.target.value)}
                  options={teams.map(({ id, name }) => ({ value: id, label: name }))}
                />
                <Select
                  name="awayTeamId"
                  label="Away team"
                  value={away}
                  onChange={(event) => setAwayTeamId(event.target.value)}
                  options={teams.map(({ id, name }) => ({ value: id, label: name }))}
                  error={sameTeams ? 'A team cannot play itself.' : undefined}
                  hint={
                    earlierMeeting && !sameTeams
                      ? `These teams already meet in ${earlierMeeting.code}.`
                      : undefined
                  }
                />
              </div>
              <div className="compact-field-row">
                <Input name="scheduledAt" label="Date and time" type="datetime-local" />
                <Select
                  name="venueId"
                  label="Venue"
                  options={[
                    { value: '', label: venues.length ? 'No venue' : 'No venues yet' },
                    ...venues.map(({ id, name }) => ({ value: id, label: name })),
                  ]}
                />
              </div>
              <details className="form-more">
                <summary>More options · code {codeValue}, public</summary>
                <div className="ps-form-stack">
                  <div className="compact-field-row">
                    <Input
                      name="code"
                      label="Match code"
                      value={codeValue}
                      onChange={(event) => setMatchCode(event.target.value)}
                      error={codeTaken ? 'Another match already uses this code.' : undefined}
                      required
                    />
                    <Input name="roundLabel" label="Round" placeholder="e.g. Group A, Final" />
                  </div>
                  <Input
                    name="name"
                    label="Match name"
                    placeholder="Optional, e.g. Opening match"
                  />
                  <Select
                    name="visibility"
                    label="Visibility"
                    defaultValue="PUBLIC"
                    hint="Public matches appear on the tournament's public pages."
                    options={[
                      { value: 'PUBLIC', label: 'Public' },
                      { value: 'UNLISTED', label: 'Unlisted (link only)' },
                      { value: 'PRIVATE', label: 'Private' },
                    ]}
                  />
                </div>
              </details>
              <Button
                type="submit"
                loading={busy}
                disabled={teams.length < 2 || sameTeams || codeTaken}
              >
                Create match
              </Button>
            </form>
          </Card>
        </div>

        <div
          id="fixture-panel-generate"
          className="fixture-tab-panel"
          role="tabpanel"
          aria-labelledby="fixture-tab-generate"
          hidden={activeFixtureTab !== 'generate'}
        >
          <Card
            className="fixture-action-card"
            title="Generate fixtures"
            description="Existing generated fixtures require explicit replacement confirmation."
          >
            <form
              className="ps-form-stack"
              onSubmit={(event) => {
                event.preventDefault();
                const data = new FormData(event.currentTarget);
                const startAt = formString(data, 'startAt');
                void action(
                  () =>
                    apiRequest(apiUrl, `${matchBase}/generate`, {
                      method: 'POST',
                      body: JSON.stringify({
                        format: data.get('format'),
                        teamIds: selectedTeams,
                        startAt: startAt ? new Date(startAt).toISOString() : null,
                        intervalMinutes: Number(data.get('intervalMinutes') || 120),
                        venueIds: data.get('venueId') ? [data.get('venueId')] : [],
                        confirmRegeneration: data.get('confirmRegeneration') === 'on',
                      }),
                    }),
                  'Fixtures generated.',
                );
              }}
            >
              <Select name="format" label="Format" options={formatOptions} />
              <fieldset className="fixture-team-picker">
                <legend>Teams</legend>
                {teams.map((team) => (
                  <label key={team.id}>
                    <input
                      type="checkbox"
                      checked={selectedTeams.includes(team.id)}
                      onChange={(event) =>
                        setSelectedTeams((current) =>
                          event.target.checked
                            ? [...current, team.id]
                            : current.filter((id) => id !== team.id),
                        )
                      }
                    />{' '}
                    {team.name}
                  </label>
                ))}
              </fieldset>
              <Input name="startAt" label="First match time" type="datetime-local" />
              <Input
                name="intervalMinutes"
                label="Minutes between matches"
                type="number"
                min={1}
                defaultValue={120}
              />
              <Select
                name="venueId"
                label="Venue rotation"
                options={[
                  { value: '', label: 'No venue' },
                  ...venues.map(({ id, name }) => ({ value: id, label: name })),
                ]}
              />
              <label>
                <input name="confirmRegeneration" type="checkbox" /> Replace existing generated
                fixtures
              </label>
              <Button type="submit" loading={busy} disabled={selectedTeams.length < 2}>
                Generate fixtures
              </Button>
            </form>
          </Card>
        </div>

        <div
          id="fixture-panel-matches"
          className="fixture-tab-panel"
          role="tabpanel"
          aria-labelledby="fixture-tab-matches"
          hidden={activeFixtureTab !== 'matches'}
        >
          <Card
            className="match-directory-card"
            title={`Matches (${matches.length})`}
            description="Professional match operations, results, officials, scoring, and broadcast access."
          >
            {matches.length ? (
              <div className="fixture-match-grid">
                {matches.map((match) => {
                  const home =
                    match.participants.find(({ side }) => side === 'HOME')?.team?.name ?? 'TBD';
                  const away =
                    match.participants.find(({ side }) => side === 'AWAY')?.team?.name ?? 'TBD';
                  const official = match.assignments.find(
                    ({ type }) => type === 'OFFICIAL',
                  )?.official;
                  const summary = match.resultSummary;
                  const scorerParams = new URLSearchParams({
                    organizationId,
                    tournamentId,
                    matchId: match.id,
                    sport: match.sport.code,
                    label: `${match.code}: ${home} vs ${away}`,
                  });
                  return (
                    <article className="fixture-match-card" key={match.id}>
                      <div>
                        <strong>
                          {match.code}: {home} vs {away}
                        </strong>
                        <small>
                          {match.scheduledAt
                            ? new Date(match.scheduledAt).toLocaleString()
                            : 'Unscheduled'}{' '}
                          / {match.venue?.name ?? 'Venue TBD'}
                        </small>
                      </div>
                      <Badge tone={statusTone(match.status)}>{match.status}</Badge>
                      <div className="fixture-scoreboard">
                        <div className="fixture-scoreboard__team">
                          <span>HOME</span>
                          <strong>{home}</strong>
                        </div>
                        <div className="fixture-scoreboard__score">
                          {summary?.homeScore !== null && summary?.homeScore !== undefined ? (
                            <>
                              <strong>{summary.homeScore}</strong>
                              <span>-</span>
                              <strong>{summary.awayScore ?? '0'}</strong>
                            </>
                          ) : (
                            <span>VS</span>
                          )}
                        </div>
                        <div className="fixture-scoreboard__team fixture-scoreboard__team--away">
                          <span>AWAY</span>
                          <strong>{away}</strong>
                        </div>
                      </div>
                      <dl className="fixture-match-meta">
                        <div>
                          <dt>Venue</dt>
                          <dd>{match.venue?.name ?? 'Venue TBD'}</dd>
                        </div>
                        <div>
                          <dt>Match official</dt>
                          <dd>{official?.displayName ?? 'Not assigned'}</dd>
                        </div>
                      </dl>
                      {summary ? (
                        <div className="fixture-result-summary">
                          <div>
                            <span>Result</span>
                            <strong>
                              {summary.outcome === 'DRAW'
                                ? 'Match drawn'
                                : summary.winnerName
                                  ? `${summary.winnerName} won`
                                  : 'Completed'}
                            </strong>
                          </div>
                          <div>
                            <span>Player of the match</span>
                            <strong>{summary.playerOfMatchName ?? 'Not selected'}</strong>
                          </div>
                          {summary.scoreDetail ? (
                            <div>
                              <span>Latest innings</span>
                              <strong>{summary.scoreDetail}</strong>
                            </div>
                          ) : null}
                        </div>
                      ) : null}
                      <div className="fixture-match-actions">
                        <a
                          className="ps-button ps-button--sm fixture-action-button fixture-action-button--score"
                          href={`${scorerUrl}/?${scorerParams.toString()}`}
                          target="_blank"
                          rel="noreferrer"
                        >
                          Score match
                        </a>
                        <a
                          className="ps-button ps-button--sm fixture-action-button fixture-action-button--overlay"
                          href={`/dashboard/tournaments/${tournamentId}/overlays?matchId=${encodeURIComponent(match.id)}`}
                        >
                          Overlay
                        </a>
                        <Button
                          size="sm"
                          variant="outline"
                          className="fixture-action-button fixture-action-button--edit"
                          onClick={() => {
                            setScheduleVenueIds(scheduleConfig.venueIds);
                            setEditingStatus(match.status);
                            setEditingMatch(match);
                          }}
                        >
                          Edit match
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          className="fixture-action-button fixture-action-button--delete"
                          disabled={busy}
                          onClick={() => {
                            if (
                              !window.confirm(
                                `Delete ${match.status.toLowerCase()} match ${match.code}? Its score and event history will no longer be available from the tournament.`,
                              )
                            )
                              return;
                            void action(
                              () =>
                                apiRequest(apiUrl, `${matchBase}/${match.id}`, {
                                  method: 'DELETE',
                                }),
                              'Match deleted.',
                            );
                          }}
                        >
                          Delete
                        </Button>
                      </div>
                    </article>
                  );
                })}
              </div>
            ) : (
              <EmptyState
                title="No matches yet"
                description={
                  teams.length < 2
                    ? 'Add at least two teams to this tournament, then schedule the matches.'
                    : `${teams.length} teams are ready. Generate a full round robin in one step, or add matches one by one.`
                }
                action={
                  teams.length < 2 ? (
                    <a
                      className="ps-button ps-button--primary ps-button--md"
                      href={`/dashboard/tournaments/${tournamentId}/teams`}
                    >
                      Add teams
                    </a>
                  ) : (
                    <div className="component-row">
                      <Button onClick={() => setActiveFixtureTab('generate')}>
                        Generate fixtures
                      </Button>
                      <Button variant="outline" onClick={() => setActiveFixtureTab('create')}>
                        Create one match
                      </Button>
                    </div>
                  )
                }
              />
            )}
          </Card>
        </div>
        <Modal
          open={Boolean(editingMatch)}
          onOpenChange={(open) => {
            if (!open) setEditingMatch(null);
          }}
          title={editingMatch ? `Edit ${editingMatch.code}` : 'Edit match'}
          description="Manage fixture details, lifecycle status, and the match official."
          footer={
            <>
              <Button variant="ghost" onClick={() => setEditingMatch(null)}>
                Cancel
              </Button>
              <Button type="submit" form="fixture-match-edit" loading={busy}>
                Save changes
              </Button>
            </>
          }
        >
          {editingMatch ? (
            <form
              id="fixture-match-edit"
              className="ps-form-stack fixture-edit-form"
              onSubmit={(event) => {
                event.preventDefault();
                const data = new FormData(event.currentTarget);
                const locked = ['LIVE', 'PAUSED', 'COMPLETED', 'FINAL'].includes(
                  editingMatch.status,
                );
                const scheduleStartAt = formString(data, 'scheduleStartAt');
                void action(async () => {
                  if (!locked) {
                    if (scheduleStartAt)
                      await apiRequest(apiUrl, `${matchBase}/schedule`, {
                        method: 'PATCH',
                        body: JSON.stringify({
                          startAt: new Date(scheduleStartAt).toISOString(),
                          intervalMinutes: Number(data.get('intervalMinutes') || 120),
                          venueIds: scheduleVenueIds,
                        }),
                      });
                    await apiRequest(apiUrl, `${matchBase}/${editingMatch.id}`, {
                      method: 'PATCH',
                      body: JSON.stringify({
                        visibility: data.get('visibility'),
                        status: data.get('status'),
                        ...(data.get('status') === 'POSTPONED'
                          ? { postponedReason: data.get('reason') }
                          : {}),
                        ...(data.get('status') === 'CANCELLED'
                          ? { cancelledReason: data.get('reason') }
                          : {}),
                      }),
                    });
                  } else if (data.get('visibility') !== editingMatch.visibility) {
                    await apiRequest(apiUrl, `${matchBase}/${editingMatch.id}`, {
                      method: 'PATCH',
                      body: JSON.stringify({ visibility: data.get('visibility') }),
                    });
                  }
                  await apiRequest(apiUrl, `${matchBase}/${editingMatch.id}/assignment`, {
                    method: 'PATCH',
                    body: JSON.stringify({
                      officialId: data.get('officialId') || null,
                      type: 'OFFICIAL',
                    }),
                  });
                }, 'Match updated.').then((saved) => {
                  if (saved) setEditingMatch(null);
                });
              }}
            >
              {['LIVE', 'PAUSED', 'COMPLETED', 'FINAL'].includes(editingMatch.status) ? (
                <p className="fixture-edit-note fixture-edit-note--locked">
                  Scoring has started, so schedule and lifecycle fields are locked. Visibility and
                  the official can still be changed.
                </p>
              ) : null}
              <div className="fixture-edit-section">
                <div className="fixture-edit-section__heading">
                  <strong>Schedule settings</strong>
                  <span>Applied across all unstarted fixtures.</span>
                </div>
                <Input
                  name="scheduleStartAt"
                  label="First match time"
                  type="datetime-local"
                  required
                  disabled={['LIVE', 'PAUSED', 'COMPLETED', 'FINAL'].includes(editingMatch.status)}
                  defaultValue={localDateTime(scheduleConfig.startAt ?? editingMatch.scheduledAt)}
                />
                <Input
                  name="intervalMinutes"
                  label="Minutes between matches"
                  type="number"
                  min={1}
                  required
                  disabled={['LIVE', 'PAUSED', 'COMPLETED', 'FINAL'].includes(editingMatch.status)}
                  defaultValue={scheduleConfig.intervalMinutes}
                />
                <fieldset
                  className="fixture-team-picker fixture-venue-picker"
                  disabled={['LIVE', 'PAUSED', 'COMPLETED', 'FINAL'].includes(editingMatch.status)}
                >
                  <legend>Venue rotation</legend>
                  {venues.length ? (
                    venues.map((venue) => (
                      <label key={venue.id}>
                        <input
                          type="checkbox"
                          checked={scheduleVenueIds.includes(venue.id)}
                          onChange={(event) =>
                            setScheduleVenueIds((current) =>
                              event.target.checked
                                ? [...current, venue.id]
                                : current.filter((id) => id !== venue.id),
                            )
                          }
                        />{' '}
                        {venue.name}
                      </label>
                    ))
                  ) : (
                    <span>No venues are available.</span>
                  )}
                </fieldset>
              </div>
              <div className="fixture-edit-section fixture-edit-section--match">
                <div className="fixture-edit-section__heading">
                  <strong>Match management</strong>
                  <span>Control the match status, visibility, and assigned official.</span>
                </div>
                <Select
                  name="status"
                  label="Match status"
                  disabled={['LIVE', 'PAUSED', 'COMPLETED', 'FINAL'].includes(editingMatch.status)}
                  value={editingStatus}
                  onChange={(event) => setEditingStatus(event.target.value)}
                  options={(editableMatchStatuses.includes(editingMatch.status)
                    ? editableMatchStatuses
                    : [editingMatch.status, ...editableMatchStatuses]
                  ).map((value) => ({ value, label: value.replaceAll('_', ' ') }))}
                />
                {editingStatus === 'POSTPONED' || editingStatus === 'CANCELLED' ? (
                  <div className="fixture-edit-field--wide fixture-reason-field">
                    <Input
                      key={editingStatus}
                      name="reason"
                      label={
                        editingStatus === 'POSTPONED' ? 'Postponed reason' : 'Cancellation reason'
                      }
                      placeholder={
                        editingStatus === 'POSTPONED'
                          ? 'Explain why this match is postponed'
                          : 'Explain why this match is cancelled'
                      }
                      required
                      autoFocus
                      defaultValue={
                        editingStatus === 'POSTPONED'
                          ? (editingMatch.postponedReason ?? '')
                          : (editingMatch.cancelledReason ?? '')
                      }
                    />
                  </div>
                ) : null}
                <Select
                  name="visibility"
                  label="Visibility"
                  defaultValue={editingMatch.visibility}
                  options={['PRIVATE', 'UNLISTED', 'PUBLIC'].map((value) => ({
                    value,
                    label: value,
                  }))}
                />
                <Select
                  name="officialId"
                  label="Match official"
                  defaultValue={
                    editingMatch.assignments.find(({ type }) => type === 'OFFICIAL')?.official.id ??
                    ''
                  }
                  options={[
                    { value: '', label: 'No official assigned' },
                    ...officials.map(({ id, displayName }) => ({ value: id, label: displayName })),
                  ]}
                />
              </div>
            </form>
          ) : null}
        </Modal>
      </OrganizerDashboardShell>
    </ToastProvider>
  );
}
