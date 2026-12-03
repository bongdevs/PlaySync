'use client';

import { PlaySyncMark } from '@playsync/ui';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { apiRequest } from './lib/api-client';

// Remembered for the whole visit so moving between public pages does not flash "Sign in".
let signedInCache: boolean | undefined;

/** Whether the visitor has a PlaySync session; undefined while it is being checked. */
function useSignedIn(apiUrl: string | undefined) {
  const [signedIn, setSignedIn] = useState(signedInCache);
  useEffect(() => {
    if (!apiUrl || signedInCache !== undefined) return;
    let active = true;
    void apiRequest(apiUrl, '/auth/me')
      .then(() => true)
      .catch(() => false)
      .then((value) => {
        signedInCache = value;
        if (active) setSignedIn(value);
      });
    return () => {
      active = false;
    };
  }, [apiUrl]);
  return signedIn;
}

export type Team = {
  id: string;
  name: string;
  shortName: string | null;
  primaryColor: string | null;
};
export type Scoreline = {
  home: string | null;
  away: string | null;
  homeDetail: string | null;
  awayDetail: string | null;
  winner: 'HOME' | 'AWAY' | null;
  batting: 'HOME' | 'AWAY' | null;
  note: string | null;
} | null;
export type HomeMatch = {
  id: string;
  code: string;
  name: string | null;
  roundLabel: string | null;
  scheduledAt: string | null;
  status: string;
  sport: string;
  phase: string | null;
  venue: { name: string; city: string | null } | null;
  tournament: { name: string; slug: string };
  participants: Array<{ side: string; slotLabel: string | null; team: Team | null }>;
  scoreline: Scoreline;
};
export type HomeTournament = {
  id: string;
  name: string;
  slug: string;
  status: string;
  city: string | null;
  startsAt: string | null;
  endsAt: string | null;
  sport: string;
  sportName: string;
  teams: number;
  matches: number;
  liveMatches: number;
};
export type HomeData = {
  live: HomeMatch[];
  upcoming: HomeMatch[];
  results: HomeMatch[];
  tournaments: HomeTournament[];
};
export type SportFilter = 'all' | 'cricket' | 'football';

export const phaseWords: Record<string, string> = {
  FIRST_HALF: '1st half',
  HALF_TIME: 'Half-time',
  SECOND_HALF: '2nd half',
  EXTRA_TIME_FIRST: 'Extra time',
  EXTRA_TIME_BREAK: 'Extra time break',
  EXTRA_TIME_SECOND: 'Extra time',
  SHOOTOUT: 'Penalties',
};

export const side = (match: HomeMatch, which: 'HOME' | 'AWAY') =>
  match.participants.find((entry) => entry.side === which);
export const teamName = (match: HomeMatch, which: 'HOME' | 'AWAY') => {
  const entry = side(match, which);
  return entry?.team?.name ?? entry?.slotLabel ?? (which === 'HOME' ? 'Home' : 'Away');
};
export const matchHref = (match: HomeMatch) =>
  `/tournaments/${encodeURIComponent(match.tournament.slug)}/matches/${match.id}/live`;

export function statusLine(match: HomeMatch) {
  if (match.status === 'PAUSED') return 'Paused';
  if (match.scoreline?.note) return match.scoreline.note;
  if (match.phase && phaseWords[match.phase]) return phaseWords[match.phase];
  return match.sport === 'cricket' ? 'In play' : 'Kick-off';
}

export function Crest({ team, fallback }: { team: Team | null | undefined; fallback: string }) {
  const label = (team?.shortName || team?.name || fallback).slice(0, 3).toUpperCase();
  return (
    <span
      className="hp-crest"
      style={{ background: team?.primaryColor ?? '#3a4a43' }}
      aria-hidden="true"
    >
      {label}
    </span>
  );
}

export function SportIcon({ sport }: { sport: string }) {
  if (sport === 'football')
    return (
      <svg className="hp-sport" viewBox="0 0 20 20" role="img" aria-label="Football">
        <circle cx="10" cy="10" r="8.6" fill="#fff" stroke="currentColor" strokeWidth="1.4" />
        <path d="M10 6.2l3.3 2.4-1.3 3.9H8l-1.3-3.9z" fill="currentColor" />
        <path
          d="M10 6.2V2M13.3 8.6l3.8-1.3M12 12.5l2.4 3.4M8 12.5l-2.4 3.4M6.7 8.6L2.9 7.3"
          stroke="currentColor"
          strokeWidth="1.2"
        />
      </svg>
    );
  return (
    <svg className="hp-sport" viewBox="0 0 20 20" role="img" aria-label="Cricket">
      <circle cx="10" cy="10" r="8.6" fill="#c2312f" />
      <path
        d="M5.2 3.6c2.6 3.4 2.6 9.4 0 12.8M14.8 3.6c-2.6 3.4-2.6 9.4 0 12.8"
        fill="none"
        stroke="#fbe7d5"
        strokeWidth="1.1"
        strokeDasharray="1.6 1.2"
      />
    </svg>
  );
}

export function ScoreRow({ match, which }: { match: HomeMatch; which: 'HOME' | 'AWAY' }) {
  const entry = side(match, which);
  const s = match.scoreline;
  const score = which === 'HOME' ? s?.home : s?.away;
  const detail = which === 'HOME' ? s?.homeDetail : s?.awayDetail;
  const lost = s?.winner && s.winner !== which;
  return (
    <div className={`hp-row${lost ? ' is-lost' : ''}${s?.batting === which ? ' is-batting' : ''}`}>
      <Crest team={entry?.team} fallback={which === 'HOME' ? 'H' : 'A'} />
      <span className="hp-row__name">{teamName(match, which)}</span>
      {detail ? <small>{detail}</small> : null}
      <b>{score ?? '–'}</b>
    </div>
  );
}

export function MatchCard({ match, kind }: { match: HomeMatch; kind: 'live' | 'result' }) {
  return (
    <a className={`hp-match hp-match--${kind}`} href={matchHref(match)}>
      <div className="hp-match__meta">
        <SportIcon sport={match.sport} />
        <span>{match.tournament.name}</span>
        {kind === 'live' ? <em className="hp-live">Live</em> : null}
      </div>
      <ScoreRow match={match} which="HOME" />
      <ScoreRow match={match} which="AWAY" />
      <p className="hp-match__note">
        {kind === 'live' ? statusLine(match) : (match.scoreline?.note ?? 'Full-time')}
      </p>
    </a>
  );
}

export function Scoreboard({ match }: { match: HomeMatch }) {
  const live = ['LIVE', 'PAUSED'].includes(match.status);
  const s = match.scoreline;
  const big = (which: 'HOME' | 'AWAY') => (which === 'HOME' ? s?.home : s?.away) ?? '–';
  return (
    <a
      className="hp-board"
      href={matchHref(match)}
      aria-label={`Open ${match.tournament.name} match`}
    >
      <div className="hp-board__top">
        {live ? <em className="hp-live">Live</em> : <em className="hp-board__tag">Up next</em>}
        <span>
          {match.tournament.name}
          {match.roundLabel ? `, ${match.roundLabel}` : ''}
        </span>
      </div>
      <div className="hp-board__teams">
        {(['HOME', 'AWAY'] as const).map((which) => {
          const entry = side(match, which);
          return (
            <div className="hp-board__team" key={which}>
              <span
                className="hp-board__stripe"
                style={{ background: entry?.team?.primaryColor ?? '#3a4a43' }}
              />
              <Crest team={entry?.team} fallback={which[0]!} />
              <strong>{teamName(match, which)}</strong>
              <small>{which === 'HOME' ? s?.homeDetail : s?.awayDetail}</small>
              <b className={s?.batting === which ? 'is-batting' : undefined}>
                {live ? big(which) : ''}
              </b>
            </div>
          );
        })}
      </div>
      <p className="hp-board__status">
        {live
          ? statusLine(match)
          : match.scheduledAt
            ? new Date(match.scheduledAt).toLocaleString(undefined, {
                weekday: 'short',
                day: 'numeric',
                month: 'short',
                hour: '2-digit',
                minute: '2-digit',
              })
            : 'Time to be confirmed'}
        <span>Open match centre</span>
      </p>
    </a>
  );
}

export function DateBlock({ iso }: { iso: string | null }) {
  if (!iso) return <span className="hp-date hp-date--tbc">TBC</span>;
  const date = new Date(iso);
  return (
    <time className="hp-date" dateTime={iso}>
      <b>{date.getDate()}</b>
      <span>{date.toLocaleString(undefined, { month: 'short' })}</span>
      <small>{date.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}</small>
    </time>
  );
}

export const sportLabel: Record<SportFilter, string> = {
  all: 'All sports',
  cricket: 'Cricket',
  football: 'Football',
};

/** Top bar shared by the public home and live pages. */
export function SiteHeader({
  apiUrl,
  liveCount,
  current,
}: {
  /** Lets the header check whether the visitor is signed in. */
  apiUrl?: string | undefined;
  liveCount?: number | undefined;
  current?: 'home' | 'live' | 'players';
}) {
  const signedIn = useSignedIn(apiUrl);
  return (
    <header className="hp-header">
      <Link href="/" className="hp-brand" aria-label="PlaySync home">
        <PlaySyncMark />
        <strong>PlaySync</strong>
      </Link>
      <nav aria-label="Main navigation" className="hp-nav">
        <Link href="/live" aria-current={current === 'live' ? 'page' : undefined}>
          Live
          {liveCount ? <span className="hp-nav__count">{liveCount}</span> : null}
        </Link>
        <Link href="/players" aria-current={current === 'players' ? 'page' : undefined}>
          Players
        </Link>
        <Link href="/#fixtures" className="hp-nav__minor">
          Fixtures
        </Link>
        <Link href="/#results">Results</Link>
        <Link href="/#tournaments">Tournaments</Link>
        <Link href="/#organizers" className="hp-nav__org">
          For organizers
        </Link>
      </nav>
      <div className="hp-header__actions">
        {signedIn ? (
          <>
            <a href="/dashboard/player-profile" className="hp-link">
              My player profile
            </a>
            <a href="/dashboard" className="hp-btn hp-btn--amber">
              Dashboard
            </a>
          </>
        ) : (
          <>
            {/* Hidden while the session check runs so it never flashes for signed-in visitors. */}
            <Link
              href="/auth"
              className="hp-link"
              style={signedIn === undefined && apiUrl ? { visibility: 'hidden' } : undefined}
            >
              Sign in
            </Link>
            <a href="/dashboard" className="hp-btn hp-btn--amber">
              Run a tournament
            </a>
          </>
        )}
      </div>
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer className="hp-footer">
      <Link href="/" className="hp-brand" aria-label="PlaySync home">
        <PlaySyncMark compact />
        <strong>PlaySync</strong>
      </Link>
      <p>Live scores and broadcast graphics for local cricket and football.</p>
    </footer>
  );
}

export function SportFilterBar({
  value,
  onChange,
  counts,
}: {
  value: SportFilter;
  onChange: (next: SportFilter) => void;
  counts?: Record<SportFilter, number> | undefined;
}) {
  return (
    <div className="hp-filter" role="group" aria-label="Filter by sport">
      {(['all', 'cricket', 'football'] as const).map((option) => (
        <button
          key={option}
          type="button"
          aria-pressed={value === option}
          onClick={() => onChange(option)}
        >
          {option !== 'all' ? (
            <span aria-hidden="true">
              <SportIcon sport={option} />
            </span>
          ) : null}
          {sportLabel[option]}
          {counts ? <span className="hp-filter__count">{counts[option]}</span> : null}
        </button>
      ))}
    </div>
  );
}

export type PlayerSport = 'cricket' | 'football';

export const playerRoles: Record<PlayerSport, Array<{ value: string; label: string }>> = {
  cricket: [
    { value: 'BATTER', label: 'Batter' },
    { value: 'BOWLER', label: 'Bowler' },
    { value: 'ALL_ROUNDER', label: 'All-rounder' },
    { value: 'WICKETKEEPER', label: 'Wicketkeeper' },
  ],
  football: [
    { value: 'GOALKEEPER', label: 'Goalkeeper' },
    { value: 'DEFENDER', label: 'Defender' },
    { value: 'MIDFIELDER', label: 'Midfielder' },
    { value: 'FORWARD', label: 'Forward' },
  ],
};

export const roleLabel = (value: string | null | undefined) =>
  [...playerRoles.cricket, ...playerRoles.football].find((role) => role.value === value)?.label ??
  null;

export const playerPhotoUrl = (apiUrl: string, code: string, version: number | null) =>
  version ? `${apiUrl}/public/players/${code}/photo?v=${version}` : null;

/** Player photo, or initials on a colour picked from the ID so the same player always matches. */
export function PlayerAvatar({
  name,
  code,
  photoUrl,
  size = 'md',
}: {
  name: string;
  code: string;
  photoUrl: string | null;
  size?: 'sm' | 'md' | 'lg';
}) {
  const palette = ['#0f3d2e', '#1f5f8b', '#7a3e9d', '#b4472f', '#2f6f4f', '#8a6a12', '#3d4f9e'];
  const digits = Number(code.replace(/\D/g, '')) || 0;
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]!.toUpperCase())
    .join('');
  return (
    <span
      className={`pl-avatar pl-avatar--${size}`}
      style={{ background: palette[digits % palette.length] }}
      aria-hidden="true"
    >
      {photoUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={photoUrl} alt="" loading="lazy" />
      ) : (
        initials
      )}
    </span>
  );
}
