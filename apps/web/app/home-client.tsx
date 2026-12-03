'use client';

import { PlaySyncMark } from '@playsync/ui';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { apiRequest } from './lib/api-client';

type Team = { id: string; name: string; shortName: string | null; primaryColor: string | null };
type Scoreline = {
  home: string | null;
  away: string | null;
  homeDetail: string | null;
  awayDetail: string | null;
  winner: 'HOME' | 'AWAY' | null;
  batting: 'HOME' | 'AWAY' | null;
  note: string | null;
} | null;
type HomeMatch = {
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
type HomeTournament = {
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
type HomeData = {
  live: HomeMatch[];
  upcoming: HomeMatch[];
  results: HomeMatch[];
  tournaments: HomeTournament[];
};
type SportFilter = 'all' | 'cricket' | 'football';

const phaseWords: Record<string, string> = {
  FIRST_HALF: '1st half',
  HALF_TIME: 'Half-time',
  SECOND_HALF: '2nd half',
  EXTRA_TIME_FIRST: 'Extra time',
  EXTRA_TIME_BREAK: 'Extra time break',
  EXTRA_TIME_SECOND: 'Extra time',
  SHOOTOUT: 'Penalties',
};

const side = (match: HomeMatch, which: 'HOME' | 'AWAY') =>
  match.participants.find((entry) => entry.side === which);
const teamName = (match: HomeMatch, which: 'HOME' | 'AWAY') => {
  const entry = side(match, which);
  return entry?.team?.name ?? entry?.slotLabel ?? (which === 'HOME' ? 'Home' : 'Away');
};
const matchHref = (match: HomeMatch) =>
  `/tournaments/${encodeURIComponent(match.tournament.slug)}/matches/${match.id}/live`;

function statusLine(match: HomeMatch) {
  if (match.status === 'PAUSED') return 'Paused';
  if (match.scoreline?.note) return match.scoreline.note;
  if (match.phase && phaseWords[match.phase]) return phaseWords[match.phase];
  return match.sport === 'cricket' ? 'In play' : 'Kick-off';
}

function Crest({ team, fallback }: { team: Team | null | undefined; fallback: string }) {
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

function SportIcon({ sport }: { sport: string }) {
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

function ScoreRow({ match, which }: { match: HomeMatch; which: 'HOME' | 'AWAY' }) {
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

function MatchCard({ match, kind }: { match: HomeMatch; kind: 'live' | 'result' }) {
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

function Scoreboard({ match }: { match: HomeMatch }) {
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

function DateBlock({ iso }: { iso: string | null }) {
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

function tournamentStatus(t: HomeTournament) {
  if (t.liveMatches) return `${t.liveMatches} live now`;
  if (t.status === 'ACTIVE') return 'In progress';
  if (t.status === 'REGISTRATION') return 'Registration open';
  if (t.status === 'COMPLETED') return 'Finished';
  return t.startsAt
    ? `Starts ${new Date(t.startsAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}`
    : 'Coming soon';
}

export function HomeClient({ apiUrl }: { apiUrl: string }) {
  const [data, setData] = useState<HomeData>();
  const [failed, setFailed] = useState(false);
  const [sport, setSport] = useState<SportFilter>('all');

  useEffect(() => {
    const load = () =>
      apiRequest<HomeData>(apiUrl, '/public/home')
        .then((next) => {
          setData(next);
          setFailed(false);
        })
        .catch(() => setFailed(true));
    void load();
    const timer = window.setInterval(() => void load(), 20_000);
    return () => window.clearInterval(timer);
  }, [apiUrl]);

  const pick = useMemo(
    () =>
      <T extends { sport: string }>(rows: T[] | undefined) =>
        (rows ?? []).filter((row) => sport === 'all' || row.sport === sport),
    [sport],
  );
  const live = pick(data?.live);
  const upcoming = pick(data?.upcoming);
  const results = pick(data?.results);
  const tournaments = pick(data?.tournaments);
  const featured =
    data?.live.find((m) => m.scoreline?.home !== null && m.scoreline?.home !== undefined) ??
    data?.live[0] ??
    data?.upcoming[0];
  const ticker = (data?.live ?? []).filter((m) => m.id !== featured?.id);

  return (
    <div className="hp">
      <header className="hp-header">
        <Link href="/" className="hp-brand" aria-label="PlaySync home">
          <PlaySyncMark />
          <strong>PlaySync</strong>
        </Link>
        <nav aria-label="Main navigation" className="hp-nav">
          <a href="#live">
            Live
            {data?.live.length ? <span className="hp-nav__count">{data.live.length}</span> : null}
          </a>
          <a href="#fixtures">Fixtures</a>
          <a href="#results">Results</a>
          <a href="#tournaments">Tournaments</a>
          <a href="#organizers">For organizers</a>
        </nav>
        <div className="hp-header__actions">
          <Link href="/auth" className="hp-link">
            Sign in
          </Link>
          <a href="/dashboard" className="hp-btn hp-btn--amber">
            Run a tournament
          </a>
        </div>
      </header>

      <section className="hp-hero">
        <div className="hp-hero__copy">
          <h1>Every ball, every goal, live from the ground.</h1>
          <p>
            Follow local cricket and football as it happens, or run your own tournament with phone
            scoring, public match pages and OBS graphics.
          </p>
          <div className="hp-hero__actions">
            <a href="#live" className="hp-btn hp-btn--amber">
              See live matches
            </a>
            <a href="#organizers" className="hp-btn hp-btn--ghost">
              How it works for organizers
            </a>
          </div>
        </div>
        <div className="hp-hero__board">
          {featured ? (
            <Scoreboard match={featured} />
          ) : (
            <div className="hp-board hp-board--empty">
              <p>
                {failed
                  ? 'Live scores are unavailable right now.'
                  : data
                    ? 'No matches are on right now.'
                    : 'Loading live scores…'}
              </p>
            </div>
          )}
        </div>
        {ticker.length ? (
          <div className="hp-ticker" aria-label="Other live matches">
            {ticker.map((match) => (
              <a key={match.id} href={matchHref(match)}>
                <SportIcon sport={match.sport} />
                <span>
                  {side(match, 'HOME')?.team?.shortName ?? teamName(match, 'HOME')}{' '}
                  <b>{match.scoreline?.home ?? '–'}</b>
                </span>
                <span>
                  {side(match, 'AWAY')?.team?.shortName ?? teamName(match, 'AWAY')}{' '}
                  <b>{match.scoreline?.away ?? '–'}</b>
                </span>
              </a>
            ))}
          </div>
        ) : null}
      </section>

      <div className="hp-filter" role="group" aria-label="Filter by sport">
        {(['all', 'cricket', 'football'] as const).map((value) => (
          <button
            key={value}
            type="button"
            aria-pressed={sport === value}
            onClick={() => setSport(value)}
          >
            {value === 'all' ? 'All sports' : value === 'cricket' ? 'Cricket' : 'Football'}
          </button>
        ))}
      </div>

      <main className="hp-main">
        <section id="live" className="hp-section">
          <h2>Live now</h2>
          {live.length ? (
            <div className="hp-grid">
              {live.map((match) => (
                <MatchCard key={match.id} match={match} kind="live" />
              ))}
            </div>
          ) : (
            <p className="hp-empty">
              No {sport === 'all' ? '' : `${sport} `}matches are live right now.
              {upcoming[0] ? ' The next one is listed under fixtures.' : ''}
            </p>
          )}
        </section>

        <div className="hp-split">
          <section id="fixtures" className="hp-section">
            <h2>Coming up</h2>
            {upcoming.length ? (
              <ol className="hp-fixtures">
                {upcoming.map((match) => (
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
            ) : (
              <p className="hp-empty">No fixtures are scheduled yet.</p>
            )}
          </section>

          <section id="results" className="hp-section">
            <h2>Results</h2>
            {results.length ? (
              <div className="hp-results">
                {results.slice(0, 6).map((match) => (
                  <MatchCard key={match.id} match={match} kind="result" />
                ))}
              </div>
            ) : (
              <p className="hp-empty">Finished matches will show up here.</p>
            )}
          </section>
        </div>

        <section id="tournaments" className="hp-section">
          <h2>Tournaments</h2>
          {tournaments.length ? (
            <ul className="hp-tournaments">
              {tournaments.map((t) => (
                <li key={t.id} className={t.liveMatches ? 'is-live' : undefined}>
                  <a href={`/tournaments/${encodeURIComponent(t.slug)}`}>
                    <SportIcon sport={t.sport} />
                    <span className="hp-tournaments__name">
                      <strong>{t.name}</strong>
                      <small>
                        {t.sportName}
                        {t.city ? `, ${t.city}` : ''}
                      </small>
                    </span>
                    <span className="hp-tournaments__num">
                      <b>{t.teams}</b> teams
                    </span>
                    <span className="hp-tournaments__num">
                      <b>{t.matches}</b> matches
                    </span>
                    <span className="hp-tournaments__status">{tournamentStatus(t)}</span>
                  </a>
                </li>
              ))}
            </ul>
          ) : (
            <p className="hp-empty">Public tournaments will be listed here.</p>
          )}
        </section>
      </main>

      <section id="organizers" className="hp-org">
        <div className="hp-org__intro">
          <h2>Run your tournament on PlaySync</h2>
          <p>Everything you need on match day, free while we launch.</p>
        </div>
        <div className="hp-org__tools">
          <article>
            <div className="hp-mini hp-mini--scorer" aria-hidden="true">
              <span>GOAL</span>
              <span>Card</span>
              <span>Sub</span>
              <span>Shot</span>
            </div>
            <h3>Score from your phone</h3>
            <p>
              Big buttons for every ball, goal and card. Works offline and syncs when the signal
              comes back.
            </p>
          </article>
          <article>
            <div className="hp-mini hp-mini--page" aria-hidden="true">
              <i />
              <i />
              <i />
            </div>
            <h3>Share a live match page</h3>
            <p>Fans follow the score, line-ups, key moments and the league table from one link.</p>
          </article>
          <article>
            <div className="hp-mini hp-mini--bug" aria-hidden="true">
              <span>DHK</span>
              <b>2 - 1</b>
              <span>CTG</span>
              <em>67:12</em>
            </div>
            <h3>Go on air with OBS</h3>
            <p>
              Add one browser source for a TV-style scorebug, goal and wicket animations and
              line-ups.
            </p>
          </article>
        </div>
        <div className="hp-org__cta">
          <a href="/dashboard" className="hp-btn hp-btn--amber">
            Create a tournament
          </a>
          <Link href="/auth" className="hp-link hp-link--light">
            Sign in to your workspace
          </Link>
        </div>
      </section>

      <footer className="hp-footer">
        <Link href="/" className="hp-brand" aria-label="PlaySync home">
          <PlaySyncMark compact />
          <strong>PlaySync</strong>
        </Link>
        <p>Live scores and broadcast graphics for local cricket and football.</p>
      </footer>
    </div>
  );
}
