'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { apiRequest } from './lib/api-client';
import {
  DateBlock,
  type HomeData,
  type HomeTournament,
  MatchCard,
  Scoreboard,
  SiteFooter,
  SiteHeader,
  type SportFilter,
  SportFilterBar,
  SportIcon,
  matchHref,
  side,
  teamName,
} from './public-site';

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
      <SiteHeader apiUrl={apiUrl} liveCount={data?.live.length} current="home" />

      <section className="hp-hero">
        <div className="hp-hero__copy">
          <h1>Every ball, every goal, live from the ground.</h1>
          <p>
            Follow local cricket and football as it happens, or run your own tournament with phone
            scoring, public match pages and OBS graphics.
          </p>
          <div className="hp-hero__actions">
            <Link href="/live" className="hp-btn hp-btn--amber">
              See live matches
            </Link>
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

      <SportFilterBar value={sport} onChange={setSport} />

      <main className="hp-main">
        <section id="live" className="hp-section">
          <div className="hp-section__head">
            <h2>Live now</h2>
            <Link href="/live" className="hp-more">
              All live matches
            </Link>
          </div>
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

      <SiteFooter />
    </div>
  );
}
