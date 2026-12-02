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
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { apiRequest } from '../../../../lib/api-client';
import type { CurrentUser, Tournament } from '../../types';

type Team = {
  id: string;
  name: string;
  shortName: string | null;
  slug: string;
  status: string;
  primaryColor: string | null;
};

type Registration = {
  id: string;
  status: string;
  team: Team;
};

type RosterEntry = { id: string; team: { id: string } };

function slugify(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 100);
}

function formString(data: FormData, key: string): string {
  const value = data.get(key);
  return typeof value === 'string' ? value : '';
}

export function TournamentTeamsClient({
  apiUrl,
  tournamentId,
}: {
  apiUrl: string;
  tournamentId: string;
}) {
  const router = useRouter();
  const [user, setUser] = useState<CurrentUser>();
  const [tournament, setTournament] = useState<Tournament>();
  const [teams, setTeams] = useState<Team[]>([]);
  const [registrations, setRegistrations] = useState<Registration[]>([]);
  const [roster, setRoster] = useState<RosterEntry[]>([]);
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [slugEdited, setSlugEdited] = useState(false);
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
      const [tournamentData, teamData, registrationData, rosterData] = await Promise.all([
        apiRequest<Tournament>(apiUrl, `${base}/tournaments/${tournamentId}`),
        apiRequest<{ items: Team[] }>(apiUrl, `${base}/teams?pageSize=100`),
        apiRequest<Registration[]>(apiUrl, `${base}/tournaments/${tournamentId}/registrations`),
        apiRequest<{ items: RosterEntry[] }>(
          apiUrl,
          `${base}/tournaments/${tournamentId}/roster?pageSize=100`,
        ),
      ]);
      setUser(me);
      setTournament(tournamentData);
      setTeams(teamData.items);
      setRegistrations(registrationData);
      setRoster(rosterData.items);
      setError('');
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Tournament teams could not be loaded.');
    } finally {
      setLoading(false);
    }
  }, [apiUrl, tournamentId]);

  useEffect(() => void load(), [load]);

  const registeredIds = useMemo(
    () =>
      new Set(
        registrations.filter(({ status }) => status !== 'WITHDRAWN').map(({ team }) => team.id),
      ),
    [registrations],
  );
  const availableTeams = teams.filter(({ id }) => !registeredIds.has(id));
  const rosterCounts = useMemo(() => {
    const counts = new Map<string, number>();
    roster.forEach(({ team }) => counts.set(team.id, (counts.get(team.id) ?? 0) + 1));
    return counts;
  }, [roster]);

  async function registerTeam(teamId: string): Promise<Registration> {
    if (!user?.activeOrganizationId) throw new Error('Choose an organization first.');
    const previousRegistration = registrations.find(({ team }) => team.id === teamId);
    if (previousRegistration?.status === 'WITHDRAWN') {
      await apiRequest(
        apiUrl,
        `/organizations/${user.activeOrganizationId}/registrations/${previousRegistration.id}`,
        { method: 'PATCH', body: JSON.stringify({ status: 'APPROVED' }) },
      );
      return previousRegistration;
    }
    const registration = await apiRequest<Registration>(
      apiUrl,
      `/organizations/${user.activeOrganizationId}/tournaments/${tournamentId}/registrations/${teamId}`,
      { method: 'POST', body: '{}' },
    );
    await apiRequest(
      apiUrl,
      `/organizations/${user.activeOrganizationId}/registrations/${registration.id}`,
      { method: 'PATCH', body: JSON.stringify({ status: 'APPROVED' }) },
    );
    return registration;
  }

  async function createTeam(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!user?.activeOrganizationId) return;
    setBusy(true);
    setError('');
    setNotice('');
    const data = new FormData(event.currentTarget);
    try {
      const team = await apiRequest<Team>(
        apiUrl,
        `/organizations/${user.activeOrganizationId}/teams`,
        {
          method: 'POST',
          body: JSON.stringify({
            name,
            shortName: data.get('shortName') || null,
            slug,
            primaryColor: data.get('primaryColor') || null,
          }),
        },
      );
      await registerTeam(team.id);
      router.push(`/dashboard/tournaments/${tournamentId}/teams/${team.id}`);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The team could not be created.');
      setBusy(false);
    }
  }

  async function addExisting(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const teamId = formString(data, 'teamId');
    if (!teamId) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await registerTeam(teamId);
      setNotice('Team added to this tournament.');
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The team could not be added.');
    } finally {
      setBusy(false);
    }
  }

  async function updateStatus(registrationId: string, status: string) {
    if (!user?.activeOrganizationId) return;
    setBusy(true);
    setError('');
    try {
      await apiRequest(
        apiUrl,
        `/organizations/${user.activeOrganizationId}/registrations/${registrationId}`,
        { method: 'PATCH', body: JSON.stringify({ status }) },
      );
      setNotice(
        status === 'WITHDRAWN' ? 'Team removed from the tournament.' : 'Registration updated.',
      );
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The registration could not be updated.');
    } finally {
      setBusy(false);
    }
  }

  if (loading || !user || !tournament) {
    return (
      <OrganizerDashboardShell title="Tournament teams">
        {error ? <p className="form-notice form-notice--error">{error}</p> : <Skeleton lines={8} />}
      </OrganizerDashboardShell>
    );
  }

  const activeRegistrations = registrations.filter(({ status }) => status !== 'WITHDRAWN');

  return (
    <OrganizerDashboardShell title="Tournament teams">
      <Breadcrumb
        items={[
          { label: 'Tournaments', href: '/dashboard/tournaments' },
          { label: tournament.name, href: `/dashboard/tournaments/${tournamentId}` },
          { label: 'Teams' },
        ]}
      />

      <section className="setup-hero">
        <div className="setup-hero__copy">
          <Badge tone="brand">Tournament setup</Badge>
          <p className="setup-hero__eyebrow">{tournament.sport.name} competition</p>
          <h1>Add the teams playing in {tournament.name}.</h1>
          <p>
            Create a new team here or add one from your organization. Then open the team to build
            its player squad.
          </p>
        </div>
        <Link
          className="ps-button ps-button--outline ps-button--md"
          href={`/dashboard/tournaments/${tournamentId}`}
        >
          Tournament overview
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
        <li className="is-current">
          <span>2</span>
          <div>
            <strong>Teams</strong>
            <small>Add participating teams</small>
          </div>
        </li>
        <li>
          <span>3</span>
          <div>
            <strong>Players</strong>
            <small>Open a team to add players</small>
          </div>
        </li>
        <li>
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

      <div className="setup-layout">
        <Card
          title="Create a team"
          description="The team will be added to this tournament automatically."
          className="setup-form-card"
        >
          <form className="ps-form-stack" onSubmit={(event) => void createTeam(event)}>
            <Input
              name="name"
              label="Team name"
              value={name}
              onChange={(event) => {
                const value = event.target.value;
                setName(value);
                if (!slugEdited) setSlug(slugify(value));
              }}
              placeholder="For example, Dhaka Strikers"
              required
              autoFocus
            />
            <Input
              name="shortName"
              label="Short name"
              placeholder="For example, DKS"
              maxLength={40}
            />
            <Input
              name="slug"
              label="Team URL"
              value={slug}
              onChange={(event) => {
                setSlug(event.target.value);
                setSlugEdited(true);
              }}
              pattern="[a-z0-9]+(?:-[a-z0-9]+)*"
              hint="Created automatically from the team name."
              required
            />
            <Input name="primaryColor" label="Team color" type="color" defaultValue="#0a8484" />
            <Button type="submit" loading={busy} disabled={!name.trim() || !slug.trim()}>
              Create team and add players
            </Button>
          </form>
        </Card>

        <div className="setup-directory">
          <div className="setup-directory__heading">
            <div>
              <span>{activeRegistrations.length} participating</span>
              <h2>Tournament teams</h2>
              <p>Select a team to manage its players, jersey numbers and squad roles.</p>
            </div>
          </div>

          {activeRegistrations.length ? (
            <div className="team-management-grid">
              {activeRegistrations.map((registration) => {
                const team = registration.team;
                const playerCount = rosterCounts.get(team.id) ?? 0;
                return (
                  <article className="team-management-card" key={registration.id}>
                    <div className="team-management-card__identity">
                      <span
                        style={{ background: team.primaryColor || '#0a8484' }}
                        aria-hidden="true"
                      >
                        {(team.shortName || team.name).slice(0, 3).toUpperCase()}
                      </span>
                      <div>
                        <h3>{team.name}</h3>
                        <p>{team.shortName || team.slug}</p>
                      </div>
                    </div>
                    <div className="team-management-card__status">
                      <Badge tone={registration.status === 'APPROVED' ? 'success' : 'warning'}>
                        {registration.status}
                      </Badge>
                      <strong>{playerCount}</strong>
                      <span>{playerCount === 1 ? 'player' : 'players'}</span>
                    </div>
                    <div className="team-management-card__actions">
                      <Link
                        className="ps-button ps-button--primary ps-button--sm"
                        href={`/dashboard/tournaments/${tournamentId}/teams/${team.id}`}
                      >
                        Manage squad
                      </Link>
                      {registration.status !== 'APPROVED' ? (
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={busy}
                          onClick={() => void updateStatus(registration.id, 'APPROVED')}
                        >
                          Approve
                        </Button>
                      ) : null}
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={busy}
                        onClick={() => void updateStatus(registration.id, 'WITHDRAWN')}
                      >
                        Remove
                      </Button>
                    </div>
                  </article>
                );
              })}
            </div>
          ) : (
            <EmptyState
              title="No teams in this tournament"
              description="Create the first team using the form. It will appear here immediately."
            />
          )}

          {availableTeams.length ? (
            <Card
              title="Add an existing team"
              description="Reuse a team already saved in your organization."
              className="existing-team-card"
            >
              <form className="existing-team-form" onSubmit={(event) => void addExisting(event)}>
                <Select
                  name="teamId"
                  label="Existing team"
                  options={[
                    { value: '', label: 'Choose a team' },
                    ...availableTeams.map(({ id, name: teamName }) => ({
                      value: id,
                      label: teamName,
                    })),
                  ]}
                />
                <Button type="submit" variant="outline" loading={busy}>
                  Add to tournament
                </Button>
              </form>
            </Card>
          ) : null}
        </div>
      </div>

      {activeRegistrations.length >= 2 ? (
        <div className="setup-next-action">
          <div>
            <span>Next step</span>
            <strong>Your teams are ready. Prepare venues and officials.</strong>
          </div>
          <Link
            className="ps-button ps-button--primary ps-button--md"
            href={`/dashboard/tournaments/${tournamentId}/resources`}
          >
            Prepare resources
          </Link>
        </div>
      ) : null}
    </OrganizerDashboardShell>
  );
}
