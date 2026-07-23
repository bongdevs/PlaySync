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
  Textarea,
} from '@playsync/ui';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { apiRequest } from '../../lib/api-client';
import type { CurrentUser, Sport, Tournament, VenueOption } from './types';

function iso(form: FormData, key: string): string | null {
  const value = form.get(key);
  return typeof value === 'string' && value ? new Date(value).toISOString() : null;
}

export function TournamentListClient({ apiUrl }: { apiUrl: string }) {
  const router = useRouter();
  const [user, setUser] = useState<CurrentUser>();
  const [sports, setSports] = useState<Sport[]>([]);
  const [tournaments, setTournaments] = useState<Tournament[]>([]);
  const [venues, setVenues] = useState<VenueOption[]>([]);
  const [showCreate, setShowCreate] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [slugState, setSlugState] = useState('');

  const load = useCallback(async () => {
    try {
      const [me, sportData] = await Promise.all([
        apiRequest<CurrentUser>(apiUrl, '/auth/me'),
        apiRequest<Sport[]>(apiUrl, '/sports'),
      ]);
      setUser(me);
      setSports(sportData);
      if (me.activeOrganizationId) {
        const [items, venueData] = await Promise.all([
          apiRequest<Tournament[]>(apiUrl, `/organizations/${me.activeOrganizationId}/tournaments`),
          apiRequest<VenueOption[]>(
            apiUrl,
            `/organizations/${me.activeOrganizationId}/tournaments/options/venues`,
          ),
        ]);
        setTournaments(items);
        setVenues(venueData);
      }
    } catch {
      router.replace('/auth/login');
    }
  }, [apiUrl, router]);

  useEffect(() => {
    void load();
  }, [load]);

  async function checkSlug(slug: string) {
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) {
      setSlugState('Use lowercase letters, numbers, and hyphens.');
      return;
    }
    try {
      const result = await apiRequest<{ available: boolean; reason: string | null }>(
        apiUrl,
        `/public/tournaments/slug-availability?slug=${encodeURIComponent(slug)}`,
      );
      setSlugState(result.available ? 'Slug is available.' : `Slug is ${result.reason}.`);
    } catch (caught) {
      setSlugState(caught instanceof Error ? caught.message : 'Could not validate slug.');
    }
  }

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!user?.activeOrganizationId) return;
    setBusy(true);
    setError('');
    const form = new FormData(event.currentTarget);
    try {
      const tournament = await apiRequest<Tournament>(
        apiUrl,
        `/organizations/${user.activeOrganizationId}/tournaments`,
        {
          method: 'POST',
          body: JSON.stringify({
            name: form.get('name'),
            slug: form.get('slug'),
            sportCode: form.get('sportCode'),
            description: form.get('description'),
            organizerName: form.get('organizerName'),
            timezone: form.get('timezone'),
            countryCode: form.get('countryCode'),
            city: form.get('city'),
            defaultVenueId: form.get('defaultVenueId'),
            startsAt: iso(form, 'startsAt'),
            endsAt: iso(form, 'endsAt'),
            registrationOpensAt: iso(form, 'registrationOpensAt'),
            registrationClosesAt: iso(form, 'registrationClosesAt'),
            visibility: form.get('visibility'),
            locale: form.get('locale'),
            publicContactEmail: form.get('publicContactEmail'),
            publicContactPhone: form.get('publicContactPhone'),
            publicWebsiteUrl: form.get('publicWebsiteUrl'),
            sponsorInfo: form.get('sponsorName')
              ? [{ name: form.get('sponsorName'), websiteUrl: form.get('sponsorWebsiteUrl') }]
              : [],
            publicSettings: {
              showSponsors: true,
              showContact: true,
              showSchedule: true,
            },
          }),
        },
      );
      router.push(`/dashboard/tournaments/${tournament.id}`);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not create tournament.');
    } finally {
      setBusy(false);
    }
  }

  if (!user) {
    return (
      <OrganizerDashboardShell>
        <Skeleton lines={7} />
      </OrganizerDashboardShell>
    );
  }

  const organization = user.memberships.find(({ id }) => id === user.activeOrganizationId);
  return (
    <OrganizerDashboardShell>
      <Breadcrumb items={[{ label: 'Workspace', href: '/dashboard' }, { label: 'Tournaments' }]} />
      <div className="dashboard-intro">
        <div>
          <h2>Tournaments</h2>
          <p>Sport-independent tournament setup for {organization?.name ?? 'your workspace'}.</p>
        </div>
        <Button onClick={() => setShowCreate((value) => !value)}>
          {showCreate ? 'Close form' : 'Create tournament'}
        </Button>
      </div>
      {error ? (
        <p className="form-notice form-notice--error" role="alert">
          {error}
        </p>
      ) : null}

      {showCreate ? (
        <Card
          title="New tournament"
          description="Create a draft. Fixtures and scoring are intentionally not part of this milestone."
        >
          <form
            className="tournament-form"
            onSubmit={(event) => {
              void create(event);
            }}
          >
            <Input name="name" label="Name" required minLength={2} />
            <Input
              name="slug"
              label="Public slug"
              required
              minLength={3}
              pattern="[a-z0-9]+(?:-[a-z0-9]+)*"
              hint={slugState || 'Globally unique; lowercase letters, numbers, and hyphens.'}
              onBlur={(event) => void checkSlug(event.currentTarget.value)}
            />
            <Select
              name="sportCode"
              label="Sport"
              required
              options={sports.map(({ code, name }) => ({ value: code, label: name }))}
            />
            <Input name="organizerName" label="Organizer" defaultValue={organization?.name} />
            <Textarea name="description" label="Description" />
            <Input name="timezone" label="Timezone" defaultValue="Asia/Dhaka" required />
            <Input
              name="countryCode"
              label="Country code"
              defaultValue="BD"
              maxLength={2}
              required
            />
            <Input name="city" label="City" />
            <Select
              name="defaultVenueId"
              label="Default venue"
              options={[
                { value: '', label: 'No default venue' },
                ...venues.map(({ id, name, city }) => ({
                  value: id,
                  label: city ? `${name} — ${city}` : name,
                })),
              ]}
            />
            <Input name="startsAt" label="Start date and time" type="datetime-local" required />
            <Input name="endsAt" label="End date and time" type="datetime-local" required />
            <Input name="registrationOpensAt" label="Registration opens" type="datetime-local" />
            <Input name="registrationClosesAt" label="Registration closes" type="datetime-local" />
            <Select
              name="visibility"
              label="Visibility"
              options={[
                { value: 'PRIVATE', label: 'Private' },
                { value: 'UNLISTED', label: 'Unlisted' },
                { value: 'PUBLIC', label: 'Public' },
              ]}
            />
            <Select
              name="locale"
              label="Language"
              options={[
                { value: 'en', label: 'English' },
                { value: 'bn', label: 'বাংলা' },
              ]}
            />
            <Input name="publicContactEmail" label="Public contact email" type="email" />
            <Input name="publicContactPhone" label="Public contact phone" />
            <Input name="publicWebsiteUrl" label="Public website" type="url" />
            <Input name="sponsorName" label="Sponsor name" />
            <Input name="sponsorWebsiteUrl" label="Sponsor website" type="url" />
            <div className="tournament-form__actions">
              <Button type="submit" loading={busy}>
                Create draft
              </Button>
            </div>
          </form>
        </Card>
      ) : null}

      <Card title="Tournament dashboard" description={`${tournaments.length} tournament(s)`}>
        {tournaments.length ? (
          <div className="tournament-grid">
            {tournaments.map((tournament) => (
              <article className="tournament-card" key={tournament.id}>
                <div>
                  <Badge tone={tournament.status === 'ACTIVE' ? 'live' : 'brand'}>
                    {tournament.status}
                  </Badge>
                  <Badge>{tournament.visibility}</Badge>
                </div>
                <h3>{tournament.name}</h3>
                <p>
                  {tournament.sport.name} · {tournament.city || tournament.countryCode}
                </p>
                <div className="auth-links">
                  <Link href={`/dashboard/tournaments/${tournament.id}`}>Manage</Link>
                  {tournament.publishedAt && tournament.visibility !== 'PRIVATE' ? (
                    <Link href={`/tournaments/${tournament.slug}`}>Public page</Link>
                  ) : null}
                </div>
              </article>
            ))}
          </div>
        ) : (
          <EmptyState
            title="No tournaments yet"
            description="Create a draft tournament to configure its public page and assignments."
            action={<Button onClick={() => setShowCreate(true)}>Create tournament</Button>}
          />
        )}
      </Card>
    </OrganizerDashboardShell>
  );
}
