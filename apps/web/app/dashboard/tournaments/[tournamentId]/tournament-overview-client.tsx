'use client';

import { Badge, Breadcrumb, Card, OrganizerDashboardShell, Skeleton } from '@playsync/ui';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { apiRequest } from '../../../lib/api-client';
import type { CurrentUser, Tournament } from '../types';

export function TournamentOverviewClient({
  apiUrl,
  tournamentId,
}: {
  apiUrl: string;
  tournamentId: string;
}) {
  const [tournament, setTournament] = useState<Tournament>();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const me = await apiRequest<CurrentUser>(apiUrl, '/auth/me');
      if (!me.activeOrganizationId) throw new Error('Choose an organization first.');
      const item = await apiRequest<Tournament>(
        apiUrl,
        `/organizations/${me.activeOrganizationId}/tournaments/${tournamentId}`,
      );
      setTournament(item);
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

  if (loading || !tournament) {
    return (
      <OrganizerDashboardShell title="Tournament overview">
        {error ? <p className="form-notice form-notice--error">{error}</p> : <Skeleton lines={8} />}
      </OrganizerDashboardShell>
    );
  }

  const navigation = [
    {
      number: '00',
      title: 'Settings',
      description: 'Tournament configuration',
      href: `/dashboard/tournaments/${tournamentId}/settings`,
    },
    {
      number: '01',
      title: 'Teams',
      description: 'Build team squads',
      href: `/dashboard/tournaments/${tournamentId}/teams`,
    },
    {
      number: '02',
      title: 'Fixtures',
      description: 'Matches & officials',
      href: `/dashboard/tournaments/${tournamentId}/fixtures`,
    },
    {
      number: '03',
      title: 'Resources',
      description: 'Venues & officials',
      href: `/dashboard/tournaments/${tournamentId}/resources`,
    },
    {
      number: '04',
      title: 'Package',
      description: 'Limits & usage',
      href: `/dashboard/tournaments/${tournamentId}/entitlement`,
    },
    tournament.sport.code === 'cricket'
      ? {
          number: '05',
          title: 'Statistics',
          description: 'Table & leaders',
          href: `/dashboard/tournaments/${tournamentId}/statistics`,
        }
      : {
          number: '05',
          title: 'Football',
          description: 'Control & table',
          href: `/dashboard/tournaments/${tournamentId}/football`,
        },
  ];

  if (tournament.publishedAt && tournament.visibility !== 'PRIVATE') {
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

      <Card
        className="tournament-settings-card"
        title="Tournament settings"
        description="Manage tournament details, dates, visibility, branding, lifecycle and staff assignments."
      >
        <div className="tournament-settings-summary">
          <dl>
            <div>
              <dt>Public slug</dt>
              <dd>{tournament.slug}</dd>
            </div>
            <div>
              <dt>Timezone</dt>
              <dd>{tournament.timezone}</dd>
            </div>
            <div>
              <dt>Organizer</dt>
              <dd>{tournament.organizerName || 'Not set'}</dd>
            </div>
          </dl>
          <Link
            className="ps-button ps-button--primary ps-button--md"
            href={`/dashboard/tournaments/${tournamentId}/settings`}
          >
            Open tournament settings
          </Link>
        </div>
      </Card>
    </OrganizerDashboardShell>
  );
}
