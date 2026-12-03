'use client';

import { useEffect, useMemo, useState } from 'react';
import { apiRequest } from '../lib/api-client';
import {
  DateBlock,
  type HomeMatch,
  ScoreRow,
  SiteFooter,
  SiteHeader,
  type SportFilter,
  SportFilterBar,
  SportIcon,
  matchHref,
  statusLine,
  teamName,
} from '../public-site';

type LiveData = { live: HomeMatch[]; upcoming: HomeMatch[] };

const REFRESH_MS = 10_000;
const sports: SportFilter[] = ['all', 'cricket', 'football'];

function readSport(): SportFilter {
  const value = new URLSearchParams(window.location.search).get('sport');
  return value === 'cricket' || value === 'football' ? value : 'all';
}

function LiveCard({ match }: { match: HomeMatch }) {
  const paused = match.status === 'PAUSED';
  return (
    <a className="lw-card" href={matchHref(match)}>
      <div className="lw-card__event">
        <SportIcon sport={match.sport} />
        <span>{match.tournament.name}</span>
      </div>
      <div className="lw-card__top">
        {paused ? <em className="lw-paused">Paused</em> : <em className="hp-live">Live</em>}
        <span>{statusLine(match)}</span>
      </div>
      <ScoreRow match={match} which="HOME" />
      <ScoreRow match={match} which="AWAY" />
      <div className="lw-card__foot">
        <span>
          {[match.roundLabel, match.venue?.name].filter(Boolean).join(', ') || match.code}
        </span>
        <b>Watch live</b>
      </div>
    </a>
  );
}

export function LiveClient({ apiUrl }: { apiUrl: string }) {
  const [data, setData] = useState<LiveData>();
  const [failed, setFailed] = useState(false);
  const [updatedAt, setUpdatedAt] = useState<Date>();
  const [sport, setSportState] = useState<SportFilter>('all');

  useEffect(() => setSportState(readSport()), []);

  useEffect(() => {
    const load = () =>
      apiRequest<LiveData>(apiUrl, '/public/live')
        .then((next) => {
          setData(next);
          setFailed(false);
          setUpdatedAt(new Date());
        })
        .catch(() => setFailed(true));
    void load();
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') void load();
    }, REFRESH_MS);
    return () => window.clearInterval(timer);
  }, [apiUrl]);

  const setSport = (next: SportFilter) => {
    setSportState(next);
    const url = new URL(window.location.href);
    if (next === 'all') url.searchParams.delete('sport');
    else url.searchParams.set('sport', next);
    window.history.replaceState(null, '', url);
  };

  const counts = useMemo(() => {
    const live = data?.live ?? [];
    return Object.fromEntries(
      sports.map((s) => [s, s === 'all' ? live.length : live.filter((m) => m.sport === s).length]),
    ) as Record<SportFilter, number>;
  }, [data]);

  // Matches from the same tournament sit next to each other.
  const matches = useMemo(
    () =>
      (data?.live ?? [])
        .filter((match) => sport === 'all' || match.sport === sport)
        .sort((a, b) => a.tournament.name.localeCompare(b.tournament.name)),
    [data, sport],
  );

  const upcoming = (data?.upcoming ?? []).filter((m) => sport === 'all' || m.sport === sport);
  const shown = counts[sport];
  const sportWord = sport === 'all' ? '' : `${sport} `;

  return (
    <div className="hp">
      <SiteHeader apiUrl={apiUrl} liveCount={data?.live.length} current="live" />

      <section className="lw-hero">
        <h1>Live now</h1>
        <p aria-live="polite">
          {!data
            ? failed
              ? 'Live scores are unavailable right now. Retrying every 10 seconds.'
              : 'Loading live scores…'
            : shown
              ? `${shown} ${sportWord}${shown === 1 ? 'match' : 'matches'} on air. Scores update every 10 seconds.`
              : `No ${sportWord}matches are on air right now.`}
        </p>
      </section>

      <SportFilterBar value={sport} onChange={setSport} counts={data ? counts : undefined} />

      <main className="hp-main lw-main">
        {failed && data ? (
          <p className="lw-stale">
            Connection lost. Showing scores from{' '}
            {updatedAt?.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}.
          </p>
        ) : null}

        {matches.length ? (
          <div className="lw-grid">
            {matches.map((match) => (
              <LiveCard key={match.id} match={match} />
            ))}
          </div>
        ) : null}

        {data && !matches.length ? (
          <div className="lw-empty">
            <h2>Nothing on air{sport === 'all' ? '' : ` in ${sport}`} yet</h2>
            <p>
              Matches appear here the moment a scorer starts them.
              {sport !== 'all' ? ' ' : ''}
              {sport !== 'all' && counts.all ? (
                <button type="button" className="lw-linkbtn" onClick={() => setSport('all')}>
                  See {counts.all} live in other sports
                </button>
              ) : null}
            </p>
          </div>
        ) : null}

        {data && upcoming.length ? (
          <section className="hp-section lw-next">
            <h2>Starting next</h2>
            <ol className="hp-fixtures">
              {upcoming.slice(0, 6).map((match) => (
                <li key={match.id}>
                  <DateBlock iso={match.scheduledAt} />
                  <a href={`/tournaments/${encodeURIComponent(match.tournament.slug)}`}>
                    <strong>
                      {teamName(match, 'HOME')} <span>vs</span> {teamName(match, 'AWAY')}
                    </strong>
                    <small>
                      <SportIcon sport={match.sport} /> {match.tournament.name}
                      {match.venue ? `, ${match.venue.name}` : ''}
                    </small>
                  </a>
                </li>
              ))}
            </ol>
          </section>
        ) : null}
      </main>

      <SiteFooter />
    </div>
  );
}
