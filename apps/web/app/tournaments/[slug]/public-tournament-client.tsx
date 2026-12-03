'use client';

import { Badge, Card, EmptyState, PublicTournamentShell, Skeleton, StatCard } from '@playsync/ui';
import { useEffect, useState } from 'react';
import { apiRequest } from '../../lib/api-client';
import { orderForOverview, PublicMatchList, type PublicFixture } from './public-match-list';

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

function date(value: string | null, timezone: string): string {
  return value
    ? new Intl.DateTimeFormat('en', {
        dateStyle: 'medium',
        timeStyle: 'short',
        timeZone: timezone,
      }).format(new Date(value))
    : 'Not announced';
}

export function PublicTournamentClient({ apiUrl, slug }: { apiUrl: string; slug: string }) {
  const [tournament, setTournament] = useState<PublicTournament>();
  const [error, setError] = useState('');
  const [fixtures, setFixtures] = useState<PublicFixture[]>([]);

  useEffect(() => {
    apiRequest<PublicTournament>(apiUrl, `/public/tournaments/${encodeURIComponent(slug)}`)
      .then(setTournament)
      .catch((caught: unknown) =>
        setError(caught instanceof Error ? caught.message : 'Tournament could not be loaded.'),
      );
    // Matches are a bonus on the overview: if they fail to load, the page still works.
    apiRequest<PublicFixture[]>(apiUrl, `/public/tournaments/${encodeURIComponent(slug)}/fixtures`)
      .then(setFixtures)
      .catch(() => setFixtures([]));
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

  const logoUrl = tournament.logoFile ? `${apiUrl}/uploads/${tournament.logoFile.id}` : undefined;
  const coverUrl = tournament.coverFile
    ? `${apiUrl}/uploads/${tournament.coverFile.id}`
    : undefined;
  return (
    <PublicTournamentShell tournament={tournament.name} status={tournament.status} slug={slug}>
      <section
        className="public-tournament-hero"
        id="overview"
        style={
          coverUrl
            ? {
                backgroundImage: `linear-gradient(90deg, rgb(11 20 20 / 88%), rgb(11 20 20 / 50%)), url("${coverUrl}")`,
              }
            : undefined
        }
      >
        <div>
          {logoUrl ? (
            // Local uploads are served by the configured API and intentionally bypass Next image hosting.
            // eslint-disable-next-line @next/next/no-img-element
            <img src={logoUrl} alt={`${tournament.name} logo`} />
          ) : null}
          <Badge tone="brand">{tournament.sport.name}</Badge>
          <h1>{tournament.name}</h1>
          <p>{tournament.description || 'Tournament details and updates will appear here.'}</p>
          <small>Organized by {tournament.organizerName || 'the tournament organization'}</small>
        </div>
      </section>
      <div className="tournament-content">
        <section className="stat-grid" id="schedule">
          <StatCard label="Starts" value={date(tournament.startsAt, tournament.timezone)} />
          <StatCard label="Ends" value={date(tournament.endsAt, tournament.timezone)} />
          <StatCard
            label="Location"
            value={
              tournament.defaultVenue?.name ||
              [tournament.city, tournament.countryCode].filter(Boolean).join(', ')
            }
          />
        </section>
        {fixtures.length ? (
          <Card title="Matches" description="Live matches, upcoming fixtures and results">
            <PublicMatchList fixtures={orderForOverview(fixtures).slice(0, 6)} slug={slug} />
            {fixtures.length > 6 ? (
              <a
                className="ps-button ps-button--outline ps-button--sm"
                href={`/tournaments/${encodeURIComponent(slug)}/fixtures`}
              >
                All {fixtures.length} fixtures
              </a>
            ) : null}
          </Card>
        ) : null}
        {tournament.publicSettings.showSchedule !== false ? (
          <Card title="Registration period" description="Tournament registration schedule">
            <p>
              Opens: {date(tournament.registrationOpensAt, tournament.timezone)}
              <br />
              Closes: {date(tournament.registrationClosesAt, tournament.timezone)}
            </p>
          </Card>
        ) : null}
        <Card title="Competition" description="Server-calculated results and projections">
          <div className="public-contact">
            <a href={`/tournaments/${encodeURIComponent(slug)}/fixtures`}>Fixtures and results</a>
            <a
              href={`/tournaments/${encodeURIComponent(slug)}/${tournament.sport.code === 'football' ? 'football' : 'standings'}`}
            >
              Standings and leaderboards
            </a>
          </div>
        </Card>
        {tournament.publicSettings.showSponsors !== false && tournament.sponsorInfo.length ? (
          <Card title="Sponsors">
            <ul className="public-detail-list">
              {tournament.sponsorInfo.map((sponsor) => (
                <li key={sponsor.name}>
                  {sponsor.websiteUrl ? (
                    <a href={sponsor.websiteUrl} rel="noreferrer">
                      {sponsor.name}
                    </a>
                  ) : (
                    sponsor.name
                  )}
                </li>
              ))}
            </ul>
          </Card>
        ) : null}
        <Card title="Public information" description={`Timezone: ${tournament.timezone}`}>
          <div className="public-contact" id="contact">
            {tournament.publicSettings.showContact !== false ? (
              <>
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
              </>
            ) : null}
            {tournament.rulesFile ? (
              <a
                href={`${apiUrl}/uploads/${tournament.rulesFile.id}`}
                target="_blank"
                rel="noreferrer"
              >
                {tournament.rulesFile.originalName}
              </a>
            ) : null}
          </div>
        </Card>
      </div>
    </PublicTournamentShell>
  );
}
