'use client';

import { EmptyState, PublicTournamentShell, Skeleton } from '@playsync/ui';
import { useEffect, useMemo, useState } from 'react';
import { apiRequest } from '../../../lib/api-client';
import {
  isFinished,
  isLive,
  isUpcoming,
  PublicMatchList,
  type PublicFixture,
} from '../public-match-list';

type TournamentHead = { name: string; status: string; timezone: string; sport: { code: string } };
type View = 'all' | 'live' | 'upcoming' | 'results';

const VIEWS: Array<{ value: View; label: string }> = [
  { value: 'all', label: 'All' },
  { value: 'live', label: 'Live' },
  { value: 'upcoming', label: 'Upcoming' },
  { value: 'results', label: 'Results' },
];

export function PublicFixturesClient({ apiUrl, slug }: { apiUrl: string; slug: string }) {
  const [items, setItems] = useState<PublicFixture[]>();
  const [tournament, setTournament] = useState<TournamentHead>();
  const [error, setError] = useState('');
  const [view, setView] = useState<View>('all');

  useEffect(() => {
    const requested = new URLSearchParams(window.location.search).get('view');
    if (requested && VIEWS.some((entry) => entry.value === requested)) setView(requested as View);
    const base = `/public/tournaments/${encodeURIComponent(slug)}`;
    apiRequest<PublicFixture[]>(apiUrl, `${base}/fixtures`)
      .then(setItems)
      .catch((caught: unknown) =>
        setError(caught instanceof Error ? caught.message : 'Fixtures unavailable.'),
      );
    apiRequest<TournamentHead>(apiUrl, base)
      .then(setTournament)
      .catch(() => undefined);
  }, [apiUrl, slug]);

  const tz = tournament?.timezone;
  const filtered = useMemo(() => {
    const list = items ?? [];
    const chosen =
      view === 'live'
        ? list.filter(isLive)
        : view === 'upcoming'
          ? list.filter(isUpcoming)
          : view === 'results'
            ? list.filter(isFinished)
            : list;
    // Results read newest first; everything else in schedule order.
    return view === 'results' ? [...chosen].reverse() : chosen;
  }, [items, view]);

  const groups = useMemo(() => {
    const map = new Map<string, PublicFixture[]>();
    for (const fixture of filtered) {
      const key = fixture.scheduledAt
        ? new Intl.DateTimeFormat('en', {
            weekday: 'long',
            day: 'numeric',
            month: 'long',
            year: 'numeric',
            ...(tz ? { timeZone: tz } : {}),
          }).format(new Date(fixture.scheduledAt))
        : 'Date to be announced';
      map.set(key, [...(map.get(key) ?? []), fixture]);
    }
    return [...map.entries()];
  }, [filtered, tz]);

  const root = `/tournaments/${encodeURIComponent(slug)}`;
  const cricket = tournament?.sport.code !== 'football';
  const links = [
    { label: 'Overview', href: root },
    { label: 'Matches', href: `${root}/fixtures` },
    {
      label: cricket ? 'Standings & stats' : 'Table',
      href: `${root}/${cricket ? 'standings' : 'football'}`,
    },
  ];

  if (error)
    return (
      <PublicTournamentShell tournament="Matches" slug={slug} links={links}>
        <div className="tournament-content">
          <EmptyState title="Fixtures unavailable" description={error} />
        </div>
      </PublicTournamentShell>
    );
  if (!items)
    return (
      <PublicTournamentShell tournament={tournament?.name ?? 'Matches'} slug={slug} links={links}>
        <div className="tournament-content">
          <Skeleton lines={8} />
        </div>
      </PublicTournamentShell>
    );

  const counts: Record<View, number> = {
    all: items.length,
    live: items.filter(isLive).length,
    upcoming: items.filter(isUpcoming).length,
    results: items.filter(isFinished).length,
  };

  return (
    <PublicTournamentShell
      tournament={tournament?.name ?? 'Matches'}
      {...(tournament ? { status: tournament.status } : {})}
      slug={slug}
      links={links}
    >
      <div className="tournament-content th-content">
        <header className="th-page-head">
          <div>
            <h1>Matches</h1>
            <p>Fixtures, live scores and results{tz ? ` · times in ${tz}` : ''}</p>
          </div>
          <div className="th-filter" role="tablist" aria-label="Filter matches">
            {VIEWS.map((entry) => (
              <button
                key={entry.value}
                type="button"
                role="tab"
                aria-selected={view === entry.value}
                disabled={entry.value !== 'all' && !counts[entry.value]}
                onClick={() => {
                  setView(entry.value);
                  const url = new URL(window.location.href);
                  if (entry.value === 'all') url.searchParams.delete('view');
                  else url.searchParams.set('view', entry.value);
                  window.history.replaceState(null, '', url);
                }}
              >
                {entry.value === 'live' && counts.live ? (
                  <i className="th-dot" aria-hidden="true" />
                ) : null}
                {entry.label}
                <small>{counts[entry.value]}</small>
              </button>
            ))}
          </div>
        </header>
        {groups.length ? (
          groups.map(([label, fixtures]) => (
            <section className="th-section" key={label}>
              <header>
                <h2>{label}</h2>
              </header>
              <PublicMatchList fixtures={fixtures} slug={slug} timezone={tz} />
            </section>
          ))
        ) : (
          <EmptyState
            title={items.length ? 'Nothing here yet' : 'No published fixtures'}
            description={
              items.length
                ? 'No matches in this view. Try another filter.'
                : 'The organizer has not published a schedule yet.'
            }
          />
        )}
      </div>
    </PublicTournamentShell>
  );
}
