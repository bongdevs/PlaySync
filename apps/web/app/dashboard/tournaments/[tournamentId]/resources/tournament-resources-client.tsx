'use client';

import {
  Badge,
  Breadcrumb,
  Button,
  Card,
  EmptyState,
  Input,
  OrganizerDashboardShell,
  Select,
  Skeleton,
} from '@playsync/ui';
import Link from 'next/link';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { apiRequest } from '../../../../lib/api-client';
import type { CurrentUser, Tournament } from '../../types';

type Venue = {
  id: string;
  name: string;
  slug: string;
  city: string | null;
  pitchFieldName: string | null;
};

type Official = {
  id: string;
  displayName: string;
  type: string;
  email: string | null;
  phone: string | null;
};

function slugify(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 100);
}

export function TournamentResourcesClient({
  apiUrl,
  tournamentId,
}: {
  apiUrl: string;
  tournamentId: string;
}) {
  const [user, setUser] = useState<CurrentUser>();
  const [tournament, setTournament] = useState<Tournament>();
  const [venues, setVenues] = useState<Venue[]>([]);
  const [officials, setOfficials] = useState<Official[]>([]);
  const [venueName, setVenueName] = useState('');
  const [venueSlug, setVenueSlug] = useState('');
  const [venueSlugEdited, setVenueSlugEdited] = useState(false);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const me = await apiRequest<CurrentUser>(apiUrl, '/auth/me');
      if (!me.activeOrganizationId) throw new Error('Choose an organization first.');
      const base = `/organizations/${me.activeOrganizationId}`;
      const [tournamentData, venueData, officialData] = await Promise.all([
        apiRequest<Tournament>(apiUrl, `${base}/tournaments/${tournamentId}`),
        apiRequest<{ items: Venue[] }>(apiUrl, `${base}/venues?pageSize=100`),
        apiRequest<{ items: Official[] }>(apiUrl, `${base}/officials?pageSize=100`),
      ]);
      setUser(me);
      setTournament(tournamentData);
      setVenues(venueData.items);
      setOfficials(officialData.items);
      setError('');
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Match resources could not be loaded.');
    } finally {
      setLoading(false);
    }
  }, [apiUrl, tournamentId]);

  useEffect(() => void load(), [load]);

  async function action(work: () => Promise<unknown>, success: string) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await work();
      setNotice(success);
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The action could not be completed.');
    } finally {
      setBusy(false);
    }
  }

  async function createVenue(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    if (!user?.activeOrganizationId) return;
    const form = new FormData(event.currentTarget);
    await action(
      () =>
        apiRequest(apiUrl, `/organizations/${user.activeOrganizationId}/venues`, {
          method: 'POST',
          body: JSON.stringify({
            name: venueName,
            slug: venueSlug,
            pitchFieldName: form.get('pitchFieldName') || null,
            city: form.get('city') || null,
            countryCode: tournament?.countryCode || 'BD',
            timezone: tournament?.timezone || 'Asia/Dhaka',
          }),
        }),
      'Venue created and ready for fixtures.',
    );
    setVenueName('');
    setVenueSlug('');
    setVenueSlugEdited(false);
    formElement.reset();
  }

  async function createOfficial(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    if (!user?.activeOrganizationId) return;
    const form = new FormData(event.currentTarget);
    await action(
      () =>
        apiRequest(apiUrl, `/organizations/${user.activeOrganizationId}/officials`, {
          method: 'POST',
          body: JSON.stringify({
            displayName: form.get('displayName'),
            type: form.get('type'),
            email: form.get('email') || null,
            phone: form.get('phone') || null,
          }),
        }),
      'Official created and ready for assignment.',
    );
    formElement.reset();
  }

  async function renameVenue(venue: Venue) {
    if (!user?.activeOrganizationId) return;
    const name = window.prompt('Venue name', venue.name)?.trim();
    if (!name || name === venue.name) return;
    await action(
      () =>
        apiRequest(apiUrl, `/organizations/${user.activeOrganizationId}/venues/${venue.id}`, {
          method: 'PATCH',
          body: JSON.stringify({ name }),
        }),
      'Venue updated.',
    );
  }

  async function deleteOfficial(official: Official) {
    if (
      !user?.activeOrganizationId ||
      !window.confirm(`Remove ${official.displayName} from available officials?`)
    )
      return;
    await action(
      () =>
        apiRequest(apiUrl, `/organizations/${user.activeOrganizationId}/officials/${official.id}`, {
          method: 'DELETE',
          body: '{}',
        }),
      'Official removed.',
    );
  }

  if (loading || !user || !tournament) {
    return (
      <OrganizerDashboardShell title="Venues & officials">
        {error ? <p className="form-notice form-notice--error">{error}</p> : <Skeleton lines={8} />}
      </OrganizerDashboardShell>
    );
  }

  return (
    <OrganizerDashboardShell title="Venues & officials">
      <Breadcrumb
        items={[
          { label: 'Tournaments', href: '/dashboard/tournaments' },
          { label: tournament.name, href: `/dashboard/tournaments/${tournamentId}` },
          { label: 'Venues & officials' },
        ]}
      />

      <section className="setup-hero">
        <div className="setup-hero__copy">
          <Badge tone="brand">Match resources</Badge>
          <p className="setup-hero__eyebrow">{tournament.name}</p>
          <h1>Prepare venues and officials before scheduling matches.</h1>
          <p>
            Add the grounds, umpires, referees and scorers you will assign while building fixtures.
          </p>
        </div>
        <Link
          className="ps-button ps-button--outline ps-button--md"
          href={`/dashboard/tournaments/${tournamentId}/teams`}
        >
          Back to teams
        </Link>
      </section>

      <ol className="setup-steps" aria-label="Tournament setup progress">
        <li className="is-complete">
          <span>1</span>
          <div>
            <strong>Tournament</strong>
            <small>Competition created</small>
          </div>
        </li>
        <li className="is-complete">
          <span>2</span>
          <div>
            <strong>Teams</strong>
            <small>Build team squads</small>
          </div>
        </li>
        <li className="is-complete">
          <span>3</span>
          <div>
            <strong>Players</strong>
            <small>Players belong to teams</small>
          </div>
        </li>
        <li className="is-current">
          <span>4</span>
          <div>
            <strong>Resources</strong>
            <small>Venues and officials</small>
          </div>
        </li>
        <li>
          <span>5</span>
          <div>
            <strong>Fixtures</strong>
            <small>Schedule the matches</small>
          </div>
        </li>
      </ol>

      {error ? (
        <p className="form-notice form-notice--error" role="alert">
          {error}
        </p>
      ) : null}
      {notice ? (
        <p className="form-notice form-notice--success" role="status">
          {notice}
        </p>
      ) : null}

      <div className="tournament-resource-grid">
        <section className="tournament-resource-column">
          <Card
            title="Add a venue"
            description="Create a ground or field for this tournament's fixtures."
            className="setup-form-card"
          >
            <form className="ps-form-stack" onSubmit={(event) => void createVenue(event)}>
              <Input
                name="name"
                label="Venue name"
                value={venueName}
                onChange={(event) => {
                  const value = event.target.value;
                  setVenueName(value);
                  if (!venueSlugEdited) setVenueSlug(slugify(value));
                }}
                required
              />
              <Input name="pitchFieldName" label="Pitch or field name" />
              <Input name="city" label="City" defaultValue={tournament.city ?? ''} />
              <Input
                name="slug"
                label="Venue URL"
                value={venueSlug}
                onChange={(event) => {
                  setVenueSlug(event.target.value);
                  setVenueSlugEdited(true);
                }}
                pattern="[a-z0-9]+(?:-[a-z0-9]+)*"
                required
              />
              <Button type="submit" loading={busy} disabled={!venueName || !venueSlug}>
                Create venue
              </Button>
            </form>
          </Card>
          <div className="resource-directory-block">
            <div className="setup-directory__heading">
              <div>
                <span>{venues.length} venues</span>
                <h2>Available venues</h2>
              </div>
            </div>
            {venues.length ? (
              <div className="squad-list">
                {venues.map((venue) => (
                  <article className="resource-directory-row" key={venue.id}>
                    <span className="resource-avatar" aria-hidden="true">
                      V
                    </span>
                    <div>
                      <strong>{venue.name}</strong>
                      <small>{venue.pitchFieldName || venue.city || venue.slug}</small>
                    </div>
                    <Button size="sm" variant="outline" onClick={() => void renameVenue(venue)}>
                      Rename
                    </Button>
                  </article>
                ))}
              </div>
            ) : (
              <EmptyState
                title="No venues yet"
                description="Create the first venue before scheduling fixtures."
              />
            )}
          </div>
        </section>

        <section className="tournament-resource-column">
          <Card
            title="Add an official"
            description="Create an official who can be assigned to tournament matches."
            className="setup-form-card"
          >
            <form className="ps-form-stack" onSubmit={(event) => void createOfficial(event)}>
              <Input name="displayName" label="Official name" required />
              <Select
                name="type"
                label="Role"
                options={[
                  { value: 'UMPIRE', label: 'Umpire' },
                  { value: 'REFEREE', label: 'Referee' },
                  { value: 'ASSISTANT_REFEREE', label: 'Assistant referee' },
                  { value: 'MATCH_COMMISSIONER', label: 'Match commissioner' },
                  { value: 'SCORER', label: 'Scorer' },
                  { value: 'STREAM_OPERATOR', label: 'Stream operator' },
                  { value: 'TIMEKEEPER', label: 'Timekeeper' },
                  { value: 'OTHER', label: 'Other' },
                ]}
              />
              <Input name="email" label="Email" type="email" />
              <Input name="phone" label="Phone" />
              <Button type="submit" loading={busy}>
                Create official
              </Button>
            </form>
          </Card>
          <div className="resource-directory-block">
            <div className="setup-directory__heading">
              <div>
                <span>{officials.length} officials</span>
                <h2>Available officials</h2>
              </div>
            </div>
            {officials.length ? (
              <div className="squad-list">
                {officials.map((official) => (
                  <article className="resource-directory-row" key={official.id}>
                    <span className="resource-avatar resource-avatar--official" aria-hidden="true">
                      O
                    </span>
                    <div>
                      <strong>{official.displayName}</strong>
                      <small>{official.type.replaceAll('_', ' ')}</small>
                    </div>
                    <Button size="sm" variant="ghost" onClick={() => void deleteOfficial(official)}>
                      Remove
                    </Button>
                  </article>
                ))}
              </div>
            ) : (
              <EmptyState
                title="No officials yet"
                description="Add an official before assigning match-day roles."
              />
            )}
          </div>
        </section>
      </div>

      <div className="setup-next-action">
        <div>
          <span>Next step</span>
          <strong>Use these teams, venues and officials to build the schedule.</strong>
        </div>
        <Link
          className="ps-button ps-button--primary ps-button--md"
          href={`/dashboard/tournaments/${tournamentId}/fixtures`}
        >
          Create fixtures
        </Link>
      </div>
    </OrganizerDashboardShell>
  );
}
