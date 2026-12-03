'use client';

import { Card, EmptyState, PublicTournamentShell, Skeleton } from '@playsync/ui';
import { useEffect, useState } from 'react';
import { apiRequest } from '../../../lib/api-client';

type Fixture = {
  id: string;
  code: string;
  name: string | null;
  roundLabel: string | null;
  scheduledAt: string | null;
  status: string;
  venue: { name: string; city: string | null } | null;
  participants: Array<{
    side: string;
    slotLabel: string | null;
    team: { name: string; shortName: string | null } | null;
  }>;
};

const startedStatuses = new Set(['LIVE', 'PAUSED', 'COMPLETED', 'FINAL']);

export function PublicFixturesClient({ apiUrl, slug }: { apiUrl: string; slug: string }) {
  const [items, setItems] = useState<Fixture[]>();
  const [error, setError] = useState('');
  useEffect(() => {
    apiRequest<Fixture[]>(apiUrl, `/public/tournaments/${encodeURIComponent(slug)}/fixtures`)
      .then(setItems)
      .catch((caught: unknown) =>
        setError(caught instanceof Error ? caught.message : 'Fixtures unavailable.'),
      );
  }, [apiUrl, slug]);
  if (error)
    return (
      <PublicTournamentShell tournament="Fixtures">
        <div className="tournament-content">
          <EmptyState title="Fixtures unavailable" description={error} />
        </div>
      </PublicTournamentShell>
    );
  if (!items)
    return (
      <PublicTournamentShell tournament="Fixtures">
        <div className="tournament-content">
          <Skeleton lines={8} />
        </div>
      </PublicTournamentShell>
    );
  return (
    <PublicTournamentShell tournament="Fixtures" slug={slug}>
      <div className="tournament-content">
        <Card title="Fixtures" description="Published schedule">
          <div className="public-detail-list">
            {items.length ? (
              items.map((fixture) => (
                <article key={fixture.id}>
                  <strong>
                    {fixture.code} · {fixture.roundLabel || 'Match'}
                  </strong>
                  <p>
                    {fixture.participants
                      .map(
                        (participant) =>
                          participant.team?.shortName ||
                          participant.team?.name ||
                          participant.slotLabel ||
                          'TBD',
                      )
                      .join(' vs ')}
                  </p>
                  <small>
                    {fixture.scheduledAt
                      ? new Date(fixture.scheduledAt).toLocaleString()
                      : 'Time to be announced'}
                    {fixture.venue ? ` · ${fixture.venue.name}` : ''} · {fixture.status}
                  </small>
                  {startedStatuses.has(fixture.status) ? (
                    <p>
                      <a
                        href={`/tournaments/${encodeURIComponent(slug)}/matches/${fixture.id}/live`}
                      >
                        {fixture.status === 'LIVE' || fixture.status === 'PAUSED'
                          ? 'Watch live'
                          : 'View scorecard'}
                      </a>
                    </p>
                  ) : null}
                </article>
              ))
            ) : (
              <EmptyState
                title="No published fixtures"
                description="The organizer has not published a schedule yet."
              />
            )}
          </div>
        </Card>
      </div>
    </PublicTournamentShell>
  );
}
