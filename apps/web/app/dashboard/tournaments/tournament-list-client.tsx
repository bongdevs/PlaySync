'use client';

import {
  AlertDialog,
  Badge,
  Button,
  Card,
  EmptyState,
  Input,
  OrganizerDashboardShell,
  SearchInput,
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
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [slugState, setSlugState] = useState('');
  const [deleteTournament, setDeleteTournament] = useState<Tournament>();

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
            locale: 'en',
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
      router.push(`/dashboard/tournaments/${tournament.id}/teams`);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not create tournament.');
    } finally {
      setBusy(false);
    }
  }

  async function confirmDelete() {
    if (!user?.activeOrganizationId || !deleteTournament) return;
    setBusy(true);
    setError('');
    try {
      await apiRequest(
        apiUrl,
        `/organizations/${user.activeOrganizationId}/tournaments/${deleteTournament.id}`,
        { method: 'DELETE' },
      );
      setTournaments((current) => current.filter(({ id }) => id !== deleteTournament.id));
      setDeleteTournament(undefined);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not delete tournament.');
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
  const filteredTournaments = tournaments.filter(
    (tournament) =>
      (statusFilter === 'ALL' || tournament.status === statusFilter) &&
      (!query || tournament.name.toLowerCase().includes(query.toLowerCase())),
  );
  return (
    <OrganizerDashboardShell title="Tournaments & matches">
      <section className="management-hero management-hero--tournaments">
        <div>
          <Badge tone="brand">Competition control</Badge>
          <h1>Every tournament, match and broadcast starts here.</h1>
          <p>
            Plan cricket and football competitions for {organization?.name ?? 'your workspace'},
            then move directly into fixtures, squads, scoring and live presentation.
          </p>
        </div>
        <div className="management-hero__actions">
          <Button onClick={() => setShowCreate((value) => !value)}>
            {showCreate ? 'Close setup form' : 'Create tournament'}
          </Button>
        </div>
        <dl className="management-summary">
          <div>
            <dt>Total</dt>
            <dd>{tournaments.length}</dd>
          </div>
          <div>
            <dt>Active</dt>
            <dd>{tournaments.filter(({ status }) => status === 'ACTIVE').length}</dd>
          </div>
          <div>
            <dt>Drafts</dt>
            <dd>{tournaments.filter(({ status }) => status === 'DRAFT').length}</dd>
          </div>
          <div>
            <dt>Public</dt>
            <dd>{tournaments.filter(({ visibility }) => visibility === 'PUBLIC').length}</dd>
          </div>
        </dl>
      </section>
      {error ? (
        <p className="form-notice form-notice--error" role="alert">
          {error}
        </p>
      ) : null}

      {showCreate ? (
        <Card
          className="dashboard-section tournament-create-panel"
          title="New tournament"
          description="Start with the competition identity and schedule. Teams, fixtures, scoring and broadcast tools become available immediately after creation."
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

      <section className="tournament-directory">
        <div className="tournament-directory__heading">
          <div>
            <span>Competition directory</span>
            <h2>Your tournaments</h2>
            <p>
              Open a competition to manage its fixtures, squads, scoring, statistics and broadcast
              setup.
            </p>
          </div>
          <div className="tournament-directory__filters">
            <SearchInput
              aria-label="Search tournaments"
              placeholder="Search tournaments"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
            <Select
              aria-label="Filter by status"
              value={statusFilter}
              options={[
                { value: 'ALL', label: 'All statuses' },
                { value: 'DRAFT', label: 'Draft' },
                { value: 'REGISTRATION', label: 'Registration' },
                { value: 'SCHEDULED', label: 'Scheduled' },
                { value: 'ACTIVE', label: 'Active' },
                { value: 'COMPLETED', label: 'Completed' },
                { value: 'ARCHIVED', label: 'Archived' },
              ]}
              onChange={(event) => setStatusFilter(event.target.value)}
            />
          </div>
        </div>
        {filteredTournaments.length ? (
          <div className="tournament-grid">
            {filteredTournaments.map((tournament) => (
              <article className="tournament-card" key={tournament.id}>
                <div className="tournament-card__badges">
                  <Badge tone={tournament.status === 'ACTIVE' ? 'live' : 'brand'}>
                    {tournament.status}
                  </Badge>
                  <Badge>{tournament.visibility}</Badge>
                </div>
                <h3>{tournament.name}</h3>
                <p>
                  {tournament.sport.name} · {tournament.city || tournament.countryCode}
                </p>
                <dl className="tournament-card__meta">
                  <div>
                    <dt>Starts</dt>
                    <dd>
                      {tournament.startsAt
                        ? new Date(tournament.startsAt).toLocaleDateString()
                        : 'Not set'}
                    </dd>
                  </div>
                  <div>
                    <dt>Venue</dt>
                    <dd>{tournament.defaultVenue?.name ?? 'Flexible'}</dd>
                  </div>
                </dl>
                <div className="tournament-card__actions">
                  <Link
                    className="ps-button ps-button--sm tournament-open-button"
                    href={`/dashboard/tournaments/${tournament.id}`}
                  >
                    <span>Open tournament</span>
                    <svg viewBox="0 0 24 24" aria-hidden="true">
                      <path d="m13 5-1.4 1.4 4.6 4.6H4v2h12.2l-4.6 4.6L13 19l7-7-7-7Z" />
                    </svg>
                  </Link>
                  <Button
                    size="sm"
                    variant="outline"
                    className="tournament-delete-button"
                    disabled={busy}
                    onClick={() => setDeleteTournament(tournament)}
                  >
                    <svg viewBox="0 0 24 24" aria-hidden="true">
                      <path d="M9 3h6l1 2h4v2H4V5h4l1-2Zm-3 6h12l-1 12H7L6 9Zm3 2v7h2v-7H9Zm4 0v7h2v-7h-2Z" />
                    </svg>
                    Delete
                  </Button>
                </div>
              </article>
            ))}
          </div>
        ) : (
          <EmptyState
            title={
              query || statusFilter !== 'ALL' ? 'No matching tournaments' : 'No tournaments yet'
            }
            description={
              query || statusFilter !== 'ALL'
                ? 'Change the search or status filter.'
                : 'Create a draft tournament to configure teams, fixtures and its public page.'
            }
            action={<Button onClick={() => setShowCreate(true)}>Create tournament</Button>}
          />
        )}
      </section>
      <AlertDialog
        open={Boolean(deleteTournament)}
        onOpenChange={(open) => {
          if (!open && !busy) setDeleteTournament(undefined);
        }}
        title={`Delete ${deleteTournament?.name ?? 'tournament'}?`}
        description="This tournament will be removed from active management and public access."
        footer={
          <>
            <Button variant="ghost" disabled={busy} onClick={() => setDeleteTournament(undefined)}>
              Keep tournament
            </Button>
            <Button variant="danger" loading={busy} onClick={() => void confirmDelete()}>
              Delete tournament
            </Button>
          </>
        }
      >
        <div className="tournament-delete-warning">
          <span aria-hidden="true">
            <svg viewBox="0 0 24 24">
              <path d="M12 2 1 21h22L12 2Zm0 6 1 7h-2l1-7Zm0 10a1.25 1.25 0 1 1 0 2.5A1.25 1.25 0 0 1 12 18Z" />
            </svg>
          </span>
          <div>
            <strong>This action affects the full competition.</strong>
            <p>
              Fixtures, scoring access, assignments, registrations, and broadcast overlays will be
              disabled. Historical records remain protected for audit integrity.
            </p>
          </div>
        </div>
      </AlertDialog>
    </OrganizerDashboardShell>
  );
}
