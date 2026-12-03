'use client';

import { EmptyState, PublicTournamentShell, Skeleton } from '@playsync/ui';
import { useEffect, useState } from 'react';
import { apiRequest } from '../../lib/api-client';
import {
  isFinished,
  isLive,
  isUpcoming,
  matchTime,
  MatchCard,
  orderForOverview,
  PublicMatchList,
  TeamBadge,
  type PublicFixture,
} from './public-match-list';

type PublicTournament = {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  organizerName: string | null;
  status: string;
  visibility: string;
  locale: string;
  timezone: string;
  countryCode: string;
  city: string | null;
  startsAt: string | null;
  endsAt: string | null;
  registrationOpensAt: string | null;
  registrationClosesAt: string | null;
  publicContactEmail: string | null;
  publicContactPhone: string | null;
  publicWebsiteUrl: string | null;
  sponsorInfo: Array<{ name: string; websiteUrl?: string | null }>;
  publicSettings: {
    showSponsors?: boolean;
    showContact?: boolean;
    showSchedule?: boolean;
  };
  publishedAt: string;
  sport: { code: string; name: string; nameBn: string | null };
  defaultVenue: { name: string; city: string | null } | null;
  logoFile: { id: string } | null;
  coverFile: { id: string } | null;
  rulesFile: { id: string; originalName: string } | null;
};

type StatsTeam = { id: string; name: string; shortName: string | null };
type Statistics = {
  standings: Array<{
    teamId: string;
    rank: number;
    played: number;
    won: number;
    lost: number;
    points: number;
    netRunRate: string | number;
    team: StatsTeam;
  }>;
  leaderboards: {
    batting: Array<{
      playerId: string;
      runs: number;
      battingStrikeRate: string | number;
      player: { displayName: string };
      team: StatsTeam | null;
    }>;
    bowling: Array<{
      playerId: string;
      wickets: number;
      economy: string | number;
      player: { displayName: string };
      team: StatsTeam | null;
    }>;
  };
  outcome: { winnerTeam: { name: string }; runnerUpTeam: { name: string } } | null;
};

function day(value: string | null, timezone: string) {
  return value
    ? new Intl.DateTimeFormat('en', { day: 'numeric', month: 'short', timeZone: timezone }).format(
        new Date(value),
      )
    : null;
}
function fullDate(value: string | null, timezone: string) {
  return value
    ? new Intl.DateTimeFormat('en', {
        dateStyle: 'medium',
        timeStyle: 'short',
        timeZone: timezone,
      }).format(new Date(value))
    : 'Not announced';
}
const decimal = (value: string | number) => Number(value).toFixed(2);

export function PublicTournamentClient({ apiUrl, slug }: { apiUrl: string; slug: string }) {
  const [tournament, setTournament] = useState<PublicTournament>();
  const [error, setError] = useState('');
  const [fixtures, setFixtures] = useState<PublicFixture[]>([]);
  const [stats, setStats] = useState<Statistics | null>(null);

  useEffect(() => {
    const base = `/public/tournaments/${encodeURIComponent(slug)}`;
    apiRequest<PublicTournament>(apiUrl, base)
      .then(setTournament)
      .catch((caught: unknown) =>
        setError(caught instanceof Error ? caught.message : 'Tournament could not be loaded.'),
      );
    // Matches and statistics are extras on the overview: the page still works without them.
    apiRequest<PublicFixture[]>(apiUrl, `${base}/fixtures`)
      .then(setFixtures)
      .catch(() => setFixtures([]));
    apiRequest<Statistics>(apiUrl, `${base}/statistics`)
      .then(setStats)
      .catch(() => setStats(null));
  }, [apiUrl, slug]);

  if (error) {
    return (
      <PublicTournamentShell tournament="PlaySync">
        <div className="tournament-content">
          <EmptyState title="Tournament unavailable" description={error} />
        </div>
      </PublicTournamentShell>
    );
  }
  if (!tournament) {
    return (
      <PublicTournamentShell tournament="Loading tournament">
        <div className="tournament-content">
          <Skeleton lines={8} />
        </div>
      </PublicTournamentShell>
    );
  }

  const tz = tournament.timezone;
  const root = `/tournaments/${encodeURIComponent(slug)}`;
  const cricket = tournament.sport.code === 'cricket';
  const standingsHref = `${root}/${cricket ? 'standings' : 'football'}`;
  const logoUrl = tournament.logoFile ? `${apiUrl}/uploads/${tournament.logoFile.id}` : undefined;
  const coverUrl = tournament.coverFile
    ? `${apiUrl}/uploads/${tournament.coverFile.id}`
    : undefined;

  const ordered = orderForOverview(fixtures);
  const live = ordered.filter(isLive);
  const upcoming = ordered.filter(isUpcoming);
  const results = ordered.filter(isFinished);
  const featured = live[0] ?? upcoming[0] ?? results[0];
  const featuredLabel = live[0] ? 'Live now' : upcoming[0] ? 'Next match' : 'Latest result';

  const teamIds = new Set<string>();
  const teams: Array<{ id: string | undefined; name: string; color: string | null }> = [];
  for (const fixture of fixtures)
    for (const participant of fixture.participants) {
      const team = participant.team;
      const key = team?.id ?? team?.name;
      if (team && key && !teamIds.has(key)) {
        teamIds.add(key);
        teams.push({ id: team.id, name: team.name, color: team.primaryColor ?? null });
      }
    }

  const dates = [day(tournament.startsAt, tz), day(tournament.endsAt, tz)].filter(Boolean);
  const place =
    tournament.defaultVenue?.name ||
    [tournament.city, tournament.countryCode].filter(Boolean).join(', ');
  const topBatter = stats?.leaderboards.batting[0];
  const topBowler = stats?.leaderboards.bowling[0];
  const showContact =
    tournament.publicSettings.showContact !== false &&
    Boolean(
      tournament.publicContactEmail || tournament.publicContactPhone || tournament.publicWebsiteUrl,
    );
  const showRegistration =
    tournament.publicSettings.showSchedule !== false &&
    Boolean(tournament.registrationOpensAt || tournament.registrationClosesAt);
  const sponsors = tournament.publicSettings.showSponsors !== false ? tournament.sponsorInfo : [];

  return (
    <PublicTournamentShell
      tournament={tournament.name}
      status={tournament.status}
      slug={slug}
      links={[
        { label: 'Overview', href: root },
        { label: 'Matches', href: `${root}/fixtures` },
        { label: cricket ? 'Standings & stats' : 'Table', href: standingsHref },
      ]}
    >
      <section
        className="th-hero"
        style={
          coverUrl
            ? {
                backgroundImage: `linear-gradient(100deg, rgb(8 18 19 / 94%) 35%, rgb(8 18 19 / 55%)), url("${coverUrl}")`,
              }
            : undefined
        }
      >
        <div className="th-hero__inner">
          <div className="th-hero__intro">
            <div className="th-hero__brand">
              {logoUrl ? (
                // Local uploads are served by the configured API and intentionally bypass Next image hosting.
                // eslint-disable-next-line @next/next/no-img-element
                <img src={logoUrl} alt={`${tournament.name} logo`} />
              ) : (
                <span className="th-hero__mark" aria-hidden="true">
                  {tournament.name
                    .split(/\s+/)
                    .map((part) => part[0])
                    .join('')
                    .slice(0, 2)}
                </span>
              )}
              <div className="th-hero__tags">
                <span className="th-tag">{tournament.sport.name}</span>
                {live.length ? (
                  <span className="th-tag th-tag--live">{live.length} live</span>
                ) : tournament.status === 'COMPLETED' ? (
                  <span className="th-tag">Completed</span>
                ) : null}
              </div>
            </div>
            <h1>{tournament.name}</h1>
            {tournament.description ? <p>{tournament.description}</p> : null}
            <ul className="th-meta">
              {dates.length ? <li>📅 {dates.join(' – ')}</li> : null}
              {place ? <li>📍 {place}</li> : null}
              {teams.length ? <li>👥 {teams.length} teams</li> : null}
              {fixtures.length ? (
                <li>
                  {cricket ? '🏏' : '⚽'} {fixtures.length} matches
                </li>
              ) : null}
            </ul>
            <small className="th-hero__by">
              Organized by {tournament.organizerName || 'the tournament organization'}
            </small>
          </div>
          {featured ? (
            <div className="th-hero__featured">
              <span className={`th-featured__label${live[0] ? ' is-live' : ''}`}>
                {featuredLabel}
              </span>
              <MatchCard fixture={featured} slug={slug} timezone={tz} />
            </div>
          ) : null}
        </div>
      </section>

      <div className="tournament-content th-content">
        {stats?.outcome ? (
          <section className="th-champion">
            <span aria-hidden="true">🏆</span>
            <div>
              <small>Champions</small>
              <strong>{stats.outcome.winnerTeam.name}</strong>
              <p>Runner-up: {stats.outcome.runnerUpTeam.name}</p>
            </div>
          </section>
        ) : null}

        <div className="th-layout">
          <div className="th-main">
            {live.length > 1 || (live.length === 1 && featured !== live[0]) ? (
              <section className="th-section">
                <header>
                  <h2>
                    <i className="th-dot" aria-hidden="true" /> Live now
                  </h2>
                </header>
                <PublicMatchList fixtures={live} slug={slug} timezone={tz} />
              </section>
            ) : null}
            {upcoming.length || !results.length ? (
              <section className="th-section">
                <header>
                  <h2>Upcoming</h2>
                  {upcoming.length ? <a href={`${root}/fixtures`}>Full schedule →</a> : null}
                </header>
                {upcoming.length ? (
                  <PublicMatchList fixtures={upcoming.slice(0, 4)} slug={slug} timezone={tz} />
                ) : (
                  <p className="th-empty">
                    {fixtures.length
                      ? 'No more matches scheduled.'
                      : 'The schedule will appear here once the organizer publishes it.'}
                  </p>
                )}
              </section>
            ) : null}
            {results.length ? (
              <section className="th-section">
                <header>
                  <h2>Recent results</h2>
                  <a href={`${root}/fixtures?view=results`}>All results →</a>
                </header>
                <PublicMatchList fixtures={results.slice(0, 4)} slug={slug} timezone={tz} />
              </section>
            ) : null}
          </div>

          <aside className="th-side">
            {cricket && stats?.standings.length ? (
              <section className="th-panel">
                <header>
                  <h2>Points table</h2>
                  <a href={standingsHref}>Full table →</a>
                </header>
                <table className="th-table">
                  <thead>
                    <tr>
                      <th scope="col">#</th>
                      <th scope="col">Team</th>
                      <th scope="col">P</th>
                      <th scope="col">W</th>
                      <th scope="col">NRR</th>
                      <th scope="col">Pts</th>
                    </tr>
                  </thead>
                  <tbody>
                    {stats.standings.slice(0, 6).map((row) => (
                      <tr key={row.teamId}>
                        <td>{row.rank}</td>
                        <td>
                          <a href={`${root}/teams/${row.teamId}`}>
                            {row.team.shortName || row.team.name}
                          </a>
                        </td>
                        <td>{row.played}</td>
                        <td>{row.won}</td>
                        <td>{decimal(row.netRunRate)}</td>
                        <td>
                          <strong>{row.points}</strong>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </section>
            ) : null}

            {topBatter || topBowler ? (
              <section className="th-panel">
                <header>
                  <h2>Top performers</h2>
                  <a href={standingsHref}>Leaderboards →</a>
                </header>
                <div className="th-leaders">
                  {topBatter ? (
                    <a className="th-leader" href={`${root}/players/${topBatter.playerId}`}>
                      <small>Most runs</small>
                      <strong>{topBatter.player.displayName}</strong>
                      <span>
                        <b>{topBatter.runs}</b> runs · SR {decimal(topBatter.battingStrikeRate)}
                      </span>
                    </a>
                  ) : null}
                  {topBowler && topBowler.wickets > 0 ? (
                    <a className="th-leader" href={`${root}/players/${topBowler.playerId}`}>
                      <small>Most wickets</small>
                      <strong>{topBowler.player.displayName}</strong>
                      <span>
                        <b>{topBowler.wickets}</b> wkts · Econ {decimal(topBowler.economy)}
                      </span>
                    </a>
                  ) : null}
                </div>
              </section>
            ) : null}

            {teams.length ? (
              <section className="th-panel">
                <header>
                  <h2>Teams</h2>
                </header>
                <ul className="th-teams">
                  {teams.map((team) => (
                    <li key={team.id ?? team.name}>
                      {team.id ? (
                        <a href={`${root}/teams/${team.id}`}>
                          <TeamBadge name={team.name} color={team.color} size="sm" />
                          {team.name}
                        </a>
                      ) : (
                        <span>
                          <TeamBadge name={team.name} color={team.color} size="sm" />
                          {team.name}
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}

            {showRegistration || showContact || tournament.rulesFile || sponsors.length ? (
              <section className="th-panel">
                <header>
                  <h2>Tournament info</h2>
                </header>
                <dl className="th-info">
                  {showRegistration ? (
                    <div>
                      <dt>Registration</dt>
                      <dd>
                        {fullDate(tournament.registrationOpensAt, tz)} –{' '}
                        {fullDate(tournament.registrationClosesAt, tz)}
                      </dd>
                    </div>
                  ) : null}
                  {tournament.rulesFile ? (
                    <div>
                      <dt>Rules</dt>
                      <dd>
                        <a
                          href={`${apiUrl}/uploads/${tournament.rulesFile.id}`}
                          target="_blank"
                          rel="noreferrer"
                        >
                          {tournament.rulesFile.originalName}
                        </a>
                      </dd>
                    </div>
                  ) : null}
                  {showContact ? (
                    <div>
                      <dt>Contact</dt>
                      <dd className="th-info__links">
                        {tournament.publicContactEmail ? (
                          <a href={`mailto:${tournament.publicContactEmail}`}>
                            {tournament.publicContactEmail}
                          </a>
                        ) : null}
                        {tournament.publicContactPhone ? (
                          <a href={`tel:${tournament.publicContactPhone}`}>
                            {tournament.publicContactPhone}
                          </a>
                        ) : null}
                        {tournament.publicWebsiteUrl ? (
                          <a href={tournament.publicWebsiteUrl} rel="noreferrer">
                            Organizer website
                          </a>
                        ) : null}
                      </dd>
                    </div>
                  ) : null}
                  {sponsors.length ? (
                    <div>
                      <dt>Sponsors</dt>
                      <dd className="th-info__links">
                        {sponsors.map((sponsor) =>
                          sponsor.websiteUrl ? (
                            <a key={sponsor.name} href={sponsor.websiteUrl} rel="noreferrer">
                              {sponsor.name}
                            </a>
                          ) : (
                            <span key={sponsor.name}>{sponsor.name}</span>
                          ),
                        )}
                      </dd>
                    </div>
                  ) : null}
                </dl>
              </section>
            ) : null}
            <p className="th-foot">
              Times shown in {tz}
              {featured?.scheduledAt && !live.length && upcoming[0]
                ? ` · next: ${matchTime(upcoming[0].scheduledAt, tz)}`
                : ''}
            </p>
          </aside>
        </div>
      </div>
    </PublicTournamentShell>
  );
}
