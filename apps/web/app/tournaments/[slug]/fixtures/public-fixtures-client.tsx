'use client';

import { Card, EmptyState, PublicTournamentShell, Skeleton } from '@playsync/ui';
import { useEffect, useState } from 'react';
import { apiRequest } from '../../../lib/api-client';
import { PublicMatchList, type PublicFixture } from '../public-match-list';

export function PublicFixturesClient({ apiUrl, slug }: { apiUrl: string; slug: string }) {
  const [items, setItems] = useState<PublicFixture[]>();
  const [error, setError] = useState('');
  useEffect(() => {
    apiRequest<PublicFixture[]>(apiUrl, `/public/tournaments/${encodeURIComponent(slug)}/fixtures`)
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
          {items.length ? (
            <PublicMatchList fixtures={items} slug={slug} />
          ) : (
            <EmptyState
              title="No published fixtures"
              description="The organizer has not published a schedule yet."
            />
          )}
        </Card>
      </div>
    </PublicTournamentShell>
  );
}
