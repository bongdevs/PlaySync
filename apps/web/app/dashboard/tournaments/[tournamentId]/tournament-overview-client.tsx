'use client';

import { Badge, Breadcrumb, Card, OrganizerDashboardShell, Skeleton } from '@playsync/ui';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { apiRequest } from '../../../lib/api-client';
import type { CurrentUser, Tournament } from '../types';

type Registration = { id: string; status: string; team: { id: string; name: string } };
type RosterEntry = { id: string; team: { id: string } };
type Match = {
  id: string;
  code: string;
  name: string | null;
  scheduledAt: string | null;
  status: string;
  sport: { code: string };
  venue: { name: string } | null;
  participants: Array<{ side: string; team: { id: string; name: string } | null }>;
  resultSummary: {
    homeScore: string | null;
    awayScore: string | null;
    winnerName: string | null;
    outcome: string | null;
  } | null;
};
type Overview = {
  organizationId: string;
  tournament: Tournament;
  registrations: Registration[];
  roster: RosterEntry[];
  matches: Match[];
};

const ACTIVE_REGISTRATION = new Set(['PENDING', 'APPROVED']);
const PLAYED = new Set(['LIVE', 'PAUSED', 'COMPLETED', 'FINAL']);
const UPCOMING = new Set(['DRAFT', 'SCHEDULED', 'READY']);

function when(value: string | null) {
  if (!value) return 'Time TBD';
  return new Intl.DateTimeFormat(undefined, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date(value));
}

export function TournamentOverviewClient({
  apiUrl,
  scorerUrl,
  tournamentId,
}: {
  apiUrl: string;
  scorerUrl: string;
  tournamentId: string;
}) {
  const [data, setData] = useState<Overview>();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const me = await apiRequest<CurrentUser>(apiUrl, '/auth/me');
      if (!me.activeOrganizationId) throw new Error('Choose an organization first.');
      const base = `/organizations/${me.activeOrganizationId}/tournaments/${tournamentId}`;
      const [tournament, registrations, roster, matches] = await Promise.all([
        apiRequest<Tournament>(apiUrl, base),
        apiRequest<Registration[]>(apiUrl, `${base}/registrations`).catch(() => []),
        apiRequest<{ items: RosterEntry[] }>(apiUrl, `${base}/roster?pageSize=100`)
          .then((page) => page.items)
          .catch(() => []),
        apiRequest<{ items?: Match[] } | Match[]>(apiUrl, `${base}/matches?pageSize=100`)
          .then((page) => (Array.isArray(page) ? page : (page.items ?? [])))
          .catch(() => []),
      ]);
      setData({
        organizationId: me.activeOrganizationId,
        tournament,
        registrations,
        roster,
        matches,
      });
      setError('');
    } catch (caught) {
      setError(
        caught instanceof Error ? caught.message : 'Tournament overview could not be loaded.',
      );
    } finally {
      setLoading(false);
    }
  }, [apiUrl, tournamentId]);

  useEffect(() => void load(), [load]);

  if (loading || !data) {
    return (
      <OrganizerDashboardShell title="Tournament overview">
        {error ? <p className="form-notice form-notice--error">{error}</p> : <Skeleton lines={8} />}
      </OrganizerDashboardShell>
    );
  }

  const { tournament, registrations, roster, matches, organizationId } = data;
  const cricket = tournament.sport.code === 'cricket';
  const href = (section: string) => `/dashboard/tournaments/${tournamentId}/${section}`;
  const isPublic = Boolean(tournament.publishedAt) && tournament.visibility !== 'PRIVATE';

  // ---- Getting-started checklist ----
  const teams = registrations.filter((entry) => ACTIVE_REGISTRATION.has(entry.status));
  const teamsWithPlayers = teams.filter((entry) =>
    roster.some((player) => player.team.id === entry.team.id),
  ).length;
  const scheduled = matches.filter((match) => match.status !== 'CANCELLED');
  const played = matches.filter((match) => PLAYED.has(match.status));
  const steps = [
    {
      title: 'Add teams',
      detail: teams.length
        ? `${teams.length} team${teams.length === 1 ? '' : 's'} registered`
        : 'Register at least two teams.',
      done: teams.length >= 2,
      action: { label: teams.length ? 'Manage teams' : 'Add teams', href: href('teams') },
    },
    {
      title: 'Add players to every squad',
      detail: teams.length
        ? `${teamsWithPlayers} of ${teams.length} teams have players · ${roster.length} players`
        : 'Squads come after teams.',
      done: teams.length >= 2 && teamsWithPlayers === teams.length,
      action: { label: 'Build squads', href: href('teams') },
    },
    {
      title: 'Create fixtures',
      detail: scheduled.length
        ? `${scheduled.length} match${scheduled.length === 1 ? '' : 'es'} in the schedule`
        : 'Generate a round robin or add matches one by one.',
      done: scheduled.length > 0,
      action: {
        label: scheduled.length ? 'Open fixtures' : 'Create fixtures',
        href: href('fixtures'),
      },
    },
    {
      title: 'Publish the tournament',
      detail: isPublic
        ? 'Fans can follow the public page.'
        : 'Make it public so fans can follow live scores.',
      done: isPublic,
      action: { label: isPublic ? 'View settings' : 'Publish', href: href('settings') },
    },
    {
      title: 'Score the first match',
      detail: played.length
        ? `${played.length} match${played.length === 1 ? '' : 'es'} scored`
        : 'Open the scorer from any fixture to go live.',
      done: played.length > 0,
      action: { label: 'Go to matches', href: href('fixtures') },
    },
  ];
  const doneCount = steps.filter((step) => step.done).length;
  const nextStep = steps.findIndex((step) => !step.done);

  // ---- Match center ----
  const teamsOf = (match: Match) => {
    const home = match.participants.find((entry) => entry.side === 'HOME')?.team?.name ?? 'TBD';
    const away = match.participants.find((entry) => entry.side === 'AWAY')?.team?.name ?? 'TBD';
    return { home, away };
  };
  const scorerLink = (match: Match) => {
    const { home, away } = teamsOf(match);
    const params = new URLSearchParams({
      organizationId,
      tournamentId,
      matchId: match.id,
      sport: match.sport.code,
      label: `${match.code}: ${home} vs ${away}`,
    });
    return `${scorerUrl}/?${params.toString()}`;
  };
  const publicLink = (match: Match) => `/tournaments/${tournament.slug}/matches/${match.id}/live`;
  const live = matches.filter((match) => match.status === 'LIVE' || match.status === 'PAUSED');
  const toConfirm = matches.filter((match) => match.status === 'COMPLETED');
  const upNext = matches
    .filter((match) => UPCOMING.has(match.status))
    .sort((a, b) => (a.scheduledAt ?? '9999').localeCompare(b.scheduledAt ?? '9999'))
    .slice(0, 4);
  const finals = matches.filter((match) => match.status === 'FINAL').length;

  const matchRow = (match: Match, kind: 'live' | 'confirm' | 'next') => {
    const { home, away } = teamsOf(match);
    const summary = match.resultSummary;
    return (
      <li className="ov-match" key={match.id}>
        <div className="ov-match__info">
          <span className="ov-match__code">
            {match.code}
            {kind === 'live' ? (
              <Badge tone="live">{match.status === 'PAUSED' ? 'Paused' : 'Live'}</Badge>
            ) : null}
          </span>
          <strong>
            {home} <span>vs</span> {away}
          </strong>
          <small>
            {kind === 'confirm' && summary
              ? summary.winnerName
                ? `${summary.winnerName} won · ${summary.homeScore ?? ''} – ${summary.awayScore ?? ''}`
                : 'Result recorded'
              : `${when(match.scheduledAt)}${match.venue ? ` · ${match.venue.name}` : ''}`}
          </small>
        </div>
        <div className="ov-match__actions">
          {kind === 'confirm' ? (
            <Link
              className="ps-button ps-button--primary ps-button--sm"
              href={cricket ? href('statistics') : href('football')}
            >
              Confirm result
            </Link>
          ) : (
            <a
              className="ps-button ps-button--primary ps-button--sm"
              href={scorerLink(match)}
              target="_blank"
              rel="noreferrer"
            >
              {kind === 'live' ? 'Open scorer' : 'Start scoring'}
            </a>
          )}
          {isPublic && kind !== 'next' ? (
            <a
              className="ps-button ps-button--outline ps-button--sm"
              href={publicLink(match)}
              target="_blank"
              rel="noreferrer"
            >
              Public view
            </a>
          ) : null}
        </div>
      </li>
    );
  };

  const navigation = [
    {
      number: '00',
      title: 'Settings',
      description: 'Details & visibility',
      href: href('settings'),
    },
    { number: '01', title: 'Teams', description: 'Teams & squads', href: href('teams') },
    { number: '02', title: 'Fixtures', description: 'Matches & scoring', href: href('fixtures') },
    {
      number: '03',
      title: 'Resources',
      description: 'Venues & officials',
      href: href('resources'),
    },
    { number: '04', title: 'Package', description: 'Limits & usage', href: href('entitlement') },
    cricket
      ? {
          number: '05',
          title: 'Statistics',
          description: 'Results & leaders',
          href: href('statistics'),
        }
      : { number: '05', title: 'Football', description: 'Control & table', href: href('football') },
    { number: '06', title: 'Overlays', description: 'Stream graphics', href: href('overlays') },
  ];
  if (isPublic) {
    navigation.push({
      number: '↗',
      title: 'Public page',
      description: 'Viewer experience',
      href: `/tournaments/${tournament.slug}`,
    });
  }

  return (
    <OrganizerDashboardShell title="Tournament overview">
      <Breadcrumb
        items={[
          { label: 'Tournaments', href: '/dashboard/tournaments' },
          { label: tournament.name },
        ]}
      />

      <section className="tournament-workspace-hero">
        <div className="tournament-workspace-hero__intro">
          <div className="component-row">
            <Badge tone={tournament.status === 'ACTIVE' ? 'live' : 'brand'}>
              {tournament.status}
            </Badge>
            <Badge>{tournament.visibility}</Badge>
          </div>
          <h1>{tournament.name}</h1>
          <p>
            {tournament.sport.name} · {tournament.city || tournament.countryCode} · /tournaments/
            {tournament.slug}
          </p>
          <dl className="ov-stats">
            <div>
              <dt>Teams</dt>
              <dd>{teams.length}</dd>
            </div>
            <div>
              <dt>Players</dt>
              <dd>{roster.length}</dd>
            </div>
            <div>
              <dt>Matches</dt>
              <dd>{scheduled.length}</dd>
            </div>
            <div>
              <dt>Completed</dt>
              <dd>{finals + toConfirm.length}</dd>
            </div>
          </dl>
        </div>
        <nav className="tournament-workspace-nav" aria-label="Tournament management">
          {navigation.map((item) => (
            <Link href={item.href} key={item.title}>
              <span>{item.number}</span>
              <strong>{item.title}</strong>
              <small>{item.description}</small>
            </Link>
          ))}
        </nav>
      </section>

      {error ? (
        <p className="form-notice form-notice--error" role="alert">
          {error}
        </p>
      ) : null}

      <div className="ov-grid">
        <Card
          className="ov-card"
          title="Match center"
          description="Everything that needs you today, with one-click scoring."
        >
          {live.length || toConfirm.length || upNext.length ? (
            <div className="ov-groups">
              {live.length ? (
                <section>
                  <h3>Live now</h3>
                  <ul className="ov-matches">{live.map((match) => matchRow(match, 'live'))}</ul>
                </section>
              ) : null}
              {toConfirm.length ? (
                <section>
                  <h3>
                    Waiting for your confirmation <small>{toConfirm.length}</small>
                  </h3>
                  <ul className="ov-matches">
                    {toConfirm.map((match) => matchRow(match, 'confirm'))}
                  </ul>
                </section>
              ) : null}
              {upNext.length ? (
                <section>
                  <h3>Up next</h3>
                  <ul className="ov-matches">{upNext.map((match) => matchRow(match, 'next'))}</ul>
                </section>
              ) : null}
              <Link className="ov-more" href={href('fixtures')}>
                All {scheduled.length} matches →
              </Link>
            </div>
          ) : (
            <div className="ov-empty">
              <strong>
                {matches.length ? 'Every match is finished.' : 'No matches scheduled yet.'}
              </strong>
              <p>
                {matches.length
                  ? 'Final results are on the statistics page and the public site.'
                  : teams.length >= 2
                    ? 'Your teams are ready. Generate the fixtures to start scoring.'
                    : 'Add at least two teams, then generate the fixtures.'}
              </p>
              <Link
                className="ps-button ps-button--primary ps-button--sm"
                href={
                  matches.length
                    ? href(cricket ? 'statistics' : 'football')
                    : teams.length >= 2
                      ? href('fixtures')
                      : href('teams')
                }
              >
                {matches.length
                  ? 'View results'
                  : teams.length >= 2
                    ? 'Create fixtures'
                    : 'Add teams'}
              </Link>
            </div>
          )}
        </Card>

        <Card
          className="ov-card"
          title={doneCount === steps.length ? 'Setup complete' : 'Getting started'}
          description={`${doneCount} of ${steps.length} steps done`}
        >
          <div
            className="ov-progress"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={steps.length}
            aria-valuenow={doneCount}
          >
            <span style={{ width: `${(doneCount / steps.length) * 100}%` }} />
          </div>
          <ol className="ov-steps">
            {steps.map((step, index) => (
              <li
                key={step.title}
                className={`ov-step${step.done ? ' is-done' : ''}${index === nextStep ? ' is-next' : ''}`}
              >
                <span className="ov-step__mark" aria-hidden="true">
                  {step.done ? '✓' : index + 1}
                </span>
                <div>
                  <strong>{step.title}</strong>
                  <small>{step.detail}</small>
                </div>
                {index === nextStep ? (
                  <Link
                    className="ps-button ps-button--primary ps-button--sm"
                    href={step.action.href}
                  >
                    {step.action.label}
                  </Link>
                ) : null}
              </li>
            ))}
          </ol>
        </Card>
      </div>
    </OrganizerDashboardShell>
  );
}
