'use client';

import {
  Badge,
  Breadcrumb,
  Button,
  Card,
  FileUpload,
  Input,
  OrganizerDashboardShell,
  Select,
  Skeleton,
  Textarea,
} from '@playsync/ui';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { apiRequest } from '../../../lib/api-client';
import type { CurrentUser, Member, Sport, Tournament, VenueOption } from '../types';

const assignmentTypes = ['MANAGER', 'SCORER', 'STREAM_OPERATOR', 'TEAM_MANAGER', 'VIEWER'].map(
  (value) => ({ value, label: value.replaceAll('_', ' ') }),
);

function localDate(value: string | null): string {
  if (!value) return '';
  const date = new Date(value);
  const adjusted = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return adjusted.toISOString().slice(0, 16);
}

function iso(form: FormData, key: string): string | null {
  const value = form.get(key);
  return typeof value === 'string' && value ? new Date(value).toISOString() : null;
}

export function TournamentDetailClient({
  apiUrl,
  tournamentId,
}: {
  apiUrl: string;
  tournamentId: string;
}) {
  const router = useRouter();
  const [user, setUser] = useState<CurrentUser>();
  const [tournament, setTournament] = useState<Tournament>();
  const [sports, setSports] = useState<Sport[]>([]);
  const [members, setMembers] = useState<Member[]>([]);
  const [venues, setVenues] = useState<VenueOption[]>([]);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const [me, sportData] = await Promise.all([
        apiRequest<CurrentUser>(apiUrl, '/auth/me'),
        apiRequest<Sport[]>(apiUrl, '/sports'),
      ]);
      if (!me.activeOrganizationId) throw new Error('Choose an organization first.');
      const [item, memberData, venueData] = await Promise.all([
        apiRequest<Tournament>(
          apiUrl,
          `/organizations/${me.activeOrganizationId}/tournaments/${tournamentId}`,
        ),
        apiRequest<Member[]>(apiUrl, `/organizations/${me.activeOrganizationId}/members`),
        apiRequest<VenueOption[]>(
          apiUrl,
          `/organizations/${me.activeOrganizationId}/tournaments/options/venues`,
        ),
      ]);
      setUser(me);
      setSports(sportData);
      setTournament(item);
      setMembers(memberData);
      setVenues(venueData);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Tournament could not be loaded.');
    }
  }, [apiUrl, tournamentId]);

  useEffect(() => {
    void load();
  }, [load]);

  async function action(work: () => Promise<unknown>, success: string) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await work();
      setNotice(success);
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The action failed.');
    } finally {
      setBusy(false);
    }
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!user?.activeOrganizationId) return;
    const form = new FormData(event.currentTarget);
    await action(
      () =>
        apiRequest(
          apiUrl,
          `/organizations/${user.activeOrganizationId}/tournaments/${tournamentId}`,
          {
            method: 'PATCH',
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
                ? [
                    {
                      name: form.get('sponsorName'),
                      websiteUrl: form.get('sponsorWebsiteUrl'),
                    },
                  ]
                : [],
              publicSettings: tournament?.publicSettings ?? {
                showSponsors: true,
                showContact: true,
                showSchedule: true,
              },
            }),
          },
        ),
      'Tournament saved.',
    );
  }

  async function upload(kind: 'logo' | 'cover' | 'rules', file?: File) {
    if (!file || !user?.activeOrganizationId) return;
    const data = new FormData();
    data.set('file', file);
    await action(
      () =>
        apiRequest(
          apiUrl,
          `/organizations/${user.activeOrganizationId}/tournaments/${tournamentId}/assets/${kind}`,
          { method: 'POST', body: data },
        ),
      `${kind[0]?.toUpperCase()}${kind.slice(1)} uploaded.`,
    );
  }

  if (!tournament || !user) {
    return (
      <OrganizerDashboardShell>
        {error ? (
          <p className="form-notice form-notice--error" role="alert">
            {error}
          </p>
        ) : (
          <Skeleton lines={8} />
        )}
      </OrganizerDashboardShell>
    );
  }

  const organizationId = user.activeOrganizationId;
  const sponsor = tournament.sponsorInfo[0];
  return (
    <OrganizerDashboardShell>
      <Breadcrumb
        items={[
          { label: 'Workspace', href: '/dashboard' },
          { label: 'Tournaments', href: '/dashboard/tournaments' },
          { label: tournament.name },
        ]}
      />
      <div className="dashboard-intro">
        <div>
          <div className="component-row">
            <Badge tone={tournament.status === 'ACTIVE' ? 'live' : 'brand'}>
              {tournament.status}
            </Badge>
            <Badge>{tournament.visibility}</Badge>
          </div>
          <h2>{tournament.name}</h2>
          <p>
            {tournament.sport.name} · /tournaments/{tournament.slug}
          </p>
        </div>
        {tournament.publishedAt && tournament.visibility !== 'PRIVATE' ? (
          <Button variant="outline" onClick={() => router.push(`/tournaments/${tournament.slug}`)}>
            View public page
          </Button>
        ) : null}
        <Button
          variant="outline"
          onClick={() => router.push(`/dashboard/tournaments/${tournamentId}/overlays`)}
        >
          Overlay studio
        </Button>
      </div>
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

      <Card
        title="Tournament details"
        description="Completed tournaments require elevated permission; archived tournaments are read-only."
      >
        <form
          className="tournament-form"
          onSubmit={(event) => {
            void save(event);
          }}
        >
          <Input name="name" label="Name" defaultValue={tournament.name} required />
          <Input name="slug" label="Public slug" defaultValue={tournament.slug} required />
          <Select
            name="sportCode"
            label="Sport"
            defaultValue={tournament.sport.code}
            options={sports.map(({ code, name }) => ({ value: code, label: name }))}
          />
          <Input
            name="organizerName"
            label="Organizer"
            defaultValue={tournament.organizerName ?? ''}
          />
          <Textarea
            name="description"
            label="Description"
            defaultValue={tournament.description ?? ''}
          />
          <Input name="timezone" label="Timezone" defaultValue={tournament.timezone} />
          <Input
            name="countryCode"
            label="Country code"
            defaultValue={tournament.countryCode}
            maxLength={2}
          />
          <Input name="city" label="City" defaultValue={tournament.city ?? ''} />
          <Select
            name="defaultVenueId"
            label="Default venue"
            defaultValue={tournament.defaultVenueId ?? ''}
            options={[
              { value: '', label: 'No default venue' },
              ...venues.map(({ id, name, city }) => ({
                value: id,
                label: city ? `${name} — ${city}` : name,
              })),
            ]}
          />
          <Input
            name="startsAt"
            label="Start"
            type="datetime-local"
            defaultValue={localDate(tournament.startsAt)}
          />
          <Input
            name="endsAt"
            label="End"
            type="datetime-local"
            defaultValue={localDate(tournament.endsAt)}
          />
          <Input
            name="registrationOpensAt"
            label="Registration opens"
            type="datetime-local"
            defaultValue={localDate(tournament.registrationOpensAt)}
          />
          <Input
            name="registrationClosesAt"
            label="Registration closes"
            type="datetime-local"
            defaultValue={localDate(tournament.registrationClosesAt)}
          />
          <Select
            name="visibility"
            label="Visibility"
            defaultValue={tournament.visibility}
            options={[
              { value: 'PRIVATE', label: 'Private' },
              { value: 'UNLISTED', label: 'Unlisted' },
              { value: 'PUBLIC', label: 'Public' },
            ]}
          />
          <Select
            name="locale"
            label="Language"
            defaultValue={tournament.locale}
            options={[
              { value: 'en', label: 'English' },
              { value: 'bn', label: 'বাংলা' },
            ]}
          />
          <Input
            name="publicContactEmail"
            label="Public contact email"
            type="email"
            defaultValue={tournament.publicContactEmail ?? ''}
          />
          <Input
            name="publicContactPhone"
            label="Public contact phone"
            defaultValue={tournament.publicContactPhone ?? ''}
          />
          <Input
            name="publicWebsiteUrl"
            label="Public website"
            type="url"
            defaultValue={tournament.publicWebsiteUrl ?? ''}
          />
          <Input name="sponsorName" label="Sponsor name" defaultValue={sponsor?.name ?? ''} />
          <Input
            name="sponsorWebsiteUrl"
            label="Sponsor website"
            type="url"
            defaultValue={sponsor?.websiteUrl ?? ''}
          />
          <div className="tournament-form__actions">
            <Button type="submit" loading={busy} disabled={tournament.status === 'ARCHIVED'}>
              Save changes
            </Button>
          </div>
        </form>
      </Card>

      <Card
        title="Branding and rules"
        description="Files are written through LocalStorageProvider."
      >
        <div className="upload-grid">
          <FileUpload
            label={tournament.logoFileId ? 'Replace logo' : 'Upload logo'}
            accept="image/png,image/jpeg,image/webp"
            maxSizeLabel="JPG, PNG or WebP up to 10 MB"
            onChange={(event) => void upload('logo', event.target.files?.[0])}
          />
          <FileUpload
            label={tournament.coverFileId ? 'Replace cover' : 'Upload cover'}
            accept="image/png,image/jpeg,image/webp"
            maxSizeLabel="JPG, PNG or WebP up to 10 MB"
            onChange={(event) => void upload('cover', event.target.files?.[0])}
          />
          <FileUpload
            label={tournament.rulesFileId ? 'Replace rules PDF' : 'Upload rules PDF'}
            accept="application/pdf"
            maxSizeLabel="PDF up to 10 MB"
            onChange={(event) => void upload('rules', event.target.files?.[0])}
          />
        </div>
      </Card>

      <Card title="Lifecycle" description="Transitions are revalidated by the API.">
        <div className="component-row">
          {tournament.status === 'DRAFT' ? (
            <Button
              loading={busy}
              onClick={() =>
                void action(
                  () =>
                    apiRequest(
                      apiUrl,
                      `/organizations/${organizationId}/tournaments/${tournamentId}/publish`,
                      { method: 'POST', body: '{}' },
                    ),
                  'Tournament published.',
                )
              }
            >
              Publish
            </Button>
          ) : null}
          {tournament.status === 'REGISTRATION' || tournament.status === 'SCHEDULED' ? (
            <Button
              onClick={() =>
                void action(
                  () =>
                    apiRequest(
                      apiUrl,
                      `/organizations/${organizationId}/tournaments/${tournamentId}/status`,
                      { method: 'POST', body: JSON.stringify({ status: 'ACTIVE' }) },
                    ),
                  'Tournament activated.',
                )
              }
            >
              Start tournament
            </Button>
          ) : null}
          {tournament.status === 'ACTIVE' ? (
            <Button
              onClick={() =>
                void action(
                  () =>
                    apiRequest(
                      apiUrl,
                      `/organizations/${organizationId}/tournaments/${tournamentId}/status`,
                      { method: 'POST', body: JSON.stringify({ status: 'COMPLETED' }) },
                    ),
                  'Tournament completed.',
                )
              }
            >
              Complete
            </Button>
          ) : null}
          {!['ARCHIVED', 'ACTIVE'].includes(tournament.status) ? (
            <Button
              variant="danger"
              onClick={() => {
                if (window.confirm('Archive this tournament?')) {
                  void action(
                    () =>
                      apiRequest(
                        apiUrl,
                        `/organizations/${organizationId}/tournaments/${tournamentId}/archive`,
                        { method: 'POST', body: '{}' },
                      ),
                    'Tournament archived.',
                  );
                }
              }}
            >
              Archive
            </Button>
          ) : null}
        </div>
      </Card>

      <Card title="Tournament assignments" description="Assign active organization members.">
        <form
          className="settings-form"
          onSubmit={(event) => {
            event.preventDefault();
            const form = new FormData(event.currentTarget);
            void action(
              () =>
                apiRequest(
                  apiUrl,
                  `/organizations/${organizationId}/tournaments/${tournamentId}/assignments`,
                  {
                    method: 'POST',
                    body: JSON.stringify({
                      organizationMemberId: form.get('organizationMemberId'),
                      type: form.get('type'),
                    }),
                  },
                ),
              'Member assigned.',
            );
          }}
        >
          <Select
            name="organizationMemberId"
            label="Member"
            options={members.map(({ id, user: memberUser }) => ({
              value: id,
              label: `${memberUser.displayName} (${memberUser.email})`,
            }))}
          />
          <Select name="type" label="Assignment" options={assignmentTypes} />
          <Button type="submit" loading={busy} disabled={!members.length}>
            Assign
          </Button>
        </form>
        <div className="management-list">
          {tournament.assignments?.map((assignment) => (
            <div className="management-row" key={assignment.id}>
              <div>
                <strong>{assignment.member.user.displayName}</strong>
                <small>{assignment.member.user.email}</small>
              </div>
              <Badge>{assignment.type.replaceAll('_', ' ')}</Badge>
              <Button
                size="sm"
                variant="danger"
                onClick={() =>
                  void action(
                    () =>
                      apiRequest(
                        apiUrl,
                        `/organizations/${organizationId}/tournaments/${tournamentId}/assignments/${assignment.id}`,
                        { method: 'DELETE', body: '{}' },
                      ),
                    'Assignment removed.',
                  )
                }
              >
                Remove
              </Button>
            </div>
          ))}
        </div>
      </Card>

      {tournament.status === 'DRAFT' ? (
        <Card
          title="Duplicate draft"
          description="Copies settings, not uploaded files or fixtures."
        >
          <form
            className="settings-form"
            onSubmit={(event) => {
              event.preventDefault();
              const form = new FormData(event.currentTarget);
              void action(async () => {
                const duplicate = await apiRequest<Tournament>(
                  apiUrl,
                  `/organizations/${organizationId}/tournaments/${tournamentId}/duplicate`,
                  {
                    method: 'POST',
                    body: JSON.stringify({
                      name: form.get('duplicateName'),
                      slug: form.get('duplicateSlug'),
                    }),
                  },
                );
                router.push(`/dashboard/tournaments/${duplicate.id}`);
              }, 'Draft duplicated.');
            }}
          >
            <Input
              name="duplicateName"
              label="New name"
              defaultValue={`${tournament.name} copy`}
              required
            />
            <Input name="duplicateSlug" label="New public slug" required />
            <Button type="submit" loading={busy}>
              Duplicate
            </Button>
          </form>
        </Card>
      ) : null}
      <Link href="/dashboard/tournaments">← Back to tournaments</Link>
    </OrganizerDashboardShell>
  );
}
