'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { apiRequest } from '../lib/api-client';
import {
  PlayerAvatar,
  SiteFooter,
  SiteHeader,
  type SportFilter,
  SportFilterBar,
  SportIcon,
  playerPhotoUrl,
  roleLabel,
} from '../public-site';

export type PlayerSummary = {
  id: string;
  code: string;
  displayName: string;
  nameBn: string | null;
  city: string | null;
  primaryRole: string | null;
  sport: 'cricket' | 'football';
  photoVersion: number | null;
  tournaments: number;
  latestTeam: { id: string; name: string; primaryColor: string | null } | null;
};
type PlayerPage = { total: number; page: number; pageSize: number; items: PlayerSummary[] };

function readQuery() {
  const params = new URLSearchParams(window.location.search);
  const sport = params.get('sport');
  return {
    q: params.get('q') ?? '',
    sport: (sport === 'cricket' || sport === 'football' ? sport : 'all') as SportFilter,
  };
}

export function PlayersClient({ apiUrl }: { apiUrl: string }) {
  const [query, setQuery] = useState('');
  const [sport, setSport] = useState<SportFilter>('all');
  const [ready, setReady] = useState(false);
  const [data, setData] = useState<PlayerPage>();
  const [items, setItems] = useState<PlayerSummary[]>([]);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const request = useRef(0);

  useEffect(() => {
    const initial = readQuery();
    setQuery(initial.q);
    setSport(initial.sport);
    setReady(true);
  }, []);

  // Search as you type, a moment after the last key, and keep the URL shareable.
  useEffect(() => {
    if (!ready) return;
    const timer = window.setTimeout(() => {
      const url = new URL(window.location.href);
      if (query.trim()) url.searchParams.set('q', query.trim());
      else url.searchParams.delete('q');
      if (sport === 'all') url.searchParams.delete('sport');
      else url.searchParams.set('sport', sport);
      window.history.replaceState(null, '', url);
      setPage(1);
      void load(1, true);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [query, sport, ready]);

  async function load(nextPage: number, replace: boolean) {
    const id = ++request.current;
    setLoading(true);
    setError('');
    const params = new URLSearchParams({ page: String(nextPage), pageSize: '24' });
    if (query.trim()) params.set('q', query.trim());
    if (sport !== 'all') params.set('sport', sport);
    try {
      const result = await apiRequest<PlayerPage>(apiUrl, `/public/players?${params}`);
      if (id !== request.current) return;
      setData(result);
      setItems((current) => (replace ? result.items : [...current, ...result.items]));
    } catch (caught) {
      if (id === request.current)
        setError(caught instanceof Error ? caught.message : 'Players could not be loaded.');
    } finally {
      if (id === request.current) setLoading(false);
    }
  }

  const searching = query.trim().length > 0;

  return (
    <div className="hp">
      <SiteHeader current="players" />

      <section className="lw-hero pl-hero">
        <h1>Players</h1>
        <p>Every player keeps one PlaySync ID for all their teams and tournaments.</p>
        <form className="pl-search" role="search" onSubmit={(event) => event.preventDefault()}>
          <label htmlFor="player-search" className="ps-visually-hidden">
            Search players by name or ID
          </label>
          <svg viewBox="0 0 20 20" aria-hidden="true">
            <circle cx="8.5" cy="8.5" r="5.5" fill="none" stroke="currentColor" strokeWidth="2" />
            <path d="M13 13l4.5 4.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
          </svg>
          <input
            id="player-search"
            type="search"
            placeholder="Name or ID, e.g. CR-482193"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            autoComplete="off"
          />
        </form>
      </section>

      <SportFilterBar value={sport} onChange={setSport} />

      <main className="hp-main pl-main">
        <div className="pl-bar">
          <p aria-live="polite">
            {error
              ? error
              : !data
                ? 'Loading players…'
                : searching
                  ? `${data.total} ${data.total === 1 ? 'player matches' : 'players match'} “${query.trim()}”`
                  : `${data.total} ${data.total === 1 ? 'player' : 'players'}`}
          </p>
          <Link href="/me" className="hp-btn hp-btn--amber">
            Create your player profile
          </Link>
        </div>

        {items.length ? (
          <ul className="pl-grid">
            {items.map((player) => (
              <li key={player.id}>
                <Link href={`/players/${player.code}`} className="pl-card">
                  <PlayerAvatar
                    name={player.displayName}
                    code={player.code}
                    photoUrl={playerPhotoUrl(apiUrl, player.code, player.photoVersion)}
                  />
                  <span className="pl-card__body">
                    <strong>{player.displayName}</strong>
                    <span className="pl-card__meta">
                      <SportIcon sport={player.sport} />
                      {[roleLabel(player.primaryRole), player.city].filter(Boolean).join(', ') ||
                        (player.sport === 'cricket' ? 'Cricketer' : 'Footballer')}
                    </span>
                    <span className="pl-card__team">
                      {player.latestTeam
                        ? `${player.latestTeam.name}${player.tournaments > 1 ? ` and ${player.tournaments - 1} more` : ''}`
                        : 'No tournaments yet'}
                    </span>
                  </span>
                  <code className="pl-code">{player.code}</code>
                </Link>
              </li>
            ))}
          </ul>
        ) : data && !loading ? (
          <div className="lw-empty">
            <h2>{searching ? 'No player found' : 'No players yet'}</h2>
            <p>
              {searching
                ? 'Check the spelling, or type the six digits of the player ID.'
                : 'Players appear here once they create a profile.'}
            </p>
          </div>
        ) : null}

        {data && items.length < data.total ? (
          <button
            type="button"
            className="hp-btn pl-more"
            disabled={loading}
            onClick={() => {
              const next = page + 1;
              setPage(next);
              void load(next, false);
            }}
          >
            {loading ? 'Loading…' : 'Show more players'}
          </button>
        ) : null}
      </main>

      <SiteFooter />
    </div>
  );
}
