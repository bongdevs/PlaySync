'use client';

import {
  Badge,
  Breadcrumb,
  Button,
  Card,
  EmptyState,
  AlertDialog,
  Input,
  Modal,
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

const PALETTE = [
  '#0a8484',
  '#2563eb',
  '#dc2626',
  '#16a34a',
  '#9333ea',
  '#ea580c',
  '#db2777',
  '#ca8a04',
  '#0891b2',
  '#334155',
];

/** "Dhaka Strikers" -> "DS", "Comilla" -> "COM". */
function suggestShortName(value: string): string {
  const words = value.trim().split(/\s+/).filter(Boolean);
  if (!words.length) return '';
  const code =
    words.length > 1 ? words.map((word) => word[0]).join('') : (words[0] ?? '').slice(0, 3);
  return code
    .replace(/[^\p{L}\p{N}]/gu, '')
    .slice(0, 4)
    .toUpperCase();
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
  const [shortName, setShortName] = useState('');
  const [shortEdited, setShortEdited] = useState(false);
  const [color, setColor] = useState('');
  // Team card dialogs.
  const [editingTeam, setEditingTeam] = useState<Team | null>(null);
  const [editTeamName, setEditTeamName] = useState('');
  const [editTeamShort, setEditTeamShort] = useState('');
  const [editTeamColor, setEditTeamColor] = useState('');
  const [removingRegistration, setRemovingRegistration] = useState<Registration | null>(null);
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
    try {
      const team = await apiRequest<Team>(
        apiUrl,
        `/organizations/${user.activeOrganizationId}/teams`,
        {
          method: 'POST',
          body: JSON.stringify({
            name,
            shortName: shortName.trim() || null,
            slug,
            primaryColor: teamColor,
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

  async function saveTeamEdit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editingTeam || !user?.activeOrganizationId) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await apiRequest(
        apiUrl,
        `/organizations/${user.activeOrganizationId}/teams/${editingTeam.id}`,
        {
          method: 'PATCH',
          body: JSON.stringify({
            name: editTeamName.trim(),
            shortName: editTeamShort.trim() || null,
            primaryColor: editTeamColor || null,
          }),
        },
      );
      setNotice(`${editTeamName.trim()} was updated.`);
      setEditingTeam(null);
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The team could not be updated.');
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
  // Inline checks so mistakes show while typing, not after a failed request.
  const typedName = name.trim().toLowerCase();
  const sameName = typedName
    ? teams.find((team) => team.name.trim().toLowerCase() === typedName)
    : undefined;
  const sameNameInTournament = sameName
    ? activeRegistrations.some((registration) => registration.team.id === sameName.id)
    : false;
  const typedShort = shortName.trim().toLowerCase();
  const shortClash = typedShort
    ? activeRegistrations.find(
        (registration) => registration.team.shortName?.trim().toLowerCase() === typedShort,
      )
    : undefined;
  const slugClash = slug ? teams.some((team) => team.slug === slug) : false;
  // Registrations do not carry the colour, so read it from the organization's team list.
  const usedColors = new Set(
    activeRegistrations.map(
      (registration) =>
        teams.find((team) => team.id === registration.team.id)?.primaryColor?.toLowerCase() ??
        registration.team.primaryColor?.toLowerCase(),
    ),
  );
  const teamColor = color || PALETTE.find((entry) => !usedColors.has(entry)) || PALETTE[0]!;
  const teamsWithoutPlayers = activeRegistrations.filter(
    (registration) => !rosterCounts.get(registration.team.id),
  );
  const colorOf = (team: Pick<Team, 'id' | 'primaryColor'>) =>
    teams.find((entry) => entry.id === team.id)?.primaryColor || team.primaryColor || '#0a8484';
  const squadTarget = 11;
  const canCreate = Boolean(name.trim() && slug.trim()) && !sameName && !slugClash && !shortClash;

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
                if (!shortEdited) setShortName(suggestShortName(value));
              }}
              placeholder="For example, Dhaka Strikers"
              error={
                sameName
                  ? sameNameInTournament
                    ? 'This team is already in the tournament.'
                    : 'A team with this name already exists. Add it from "Add an existing team" instead.'
                  : undefined
              }
              required
              autoFocus
            />
            <Input
              name="shortName"
              label="Short name"
              value={shortName}
              onChange={(event) => {
                setShortName(event.target.value.toUpperCase());
                setShortEdited(true);
              }}
              placeholder="For example, DKS"
              maxLength={40}
              hint="Shown on scoreboards and match cards."
              error={
                shortClash ? `${shortClash.team.name} already uses this short name.` : undefined
              }
            />
            <fieldset className="color-swatches">
              <legend>Team color</legend>
              <div>
                {PALETTE.map((entry) => (
                  <button
                    key={entry}
                    type="button"
                    style={{ background: entry }}
                    aria-label={`Use color ${entry}`}
                    aria-pressed={teamColor === entry}
                    title={usedColors.has(entry) ? 'Already used by another team' : entry}
                    className={usedColors.has(entry) ? 'is-used' : undefined}
                    onClick={() => setColor(entry)}
                  />
                ))}
                <label className="color-swatches__custom" title="Custom color">
                  <input
                    type="color"
                    value={teamColor}
                    onChange={(event) => setColor(event.target.value)}
                    aria-label="Custom team color"
                  />
                </label>
              </div>
            </fieldset>
            <details className="form-more">
              <summary>More options</summary>
              <Input
                name="slug"
                label="Team URL"
                value={slug}
                onChange={(event) => {
                  setSlug(event.target.value);
                  setSlugEdited(true);
                }}
                pattern="[a-z0-9]+(?:-[a-z0-9]+)*"
                hint="Created automatically from the team name. Lowercase letters, numbers and dashes."
                error={slugClash && !sameName ? 'Another team already uses this URL.' : undefined}
                required
              />
            </details>
            <Button type="submit" loading={busy} disabled={!canCreate}>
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
                      <span style={{ background: colorOf(team) }} aria-hidden="true">
                        {(team.shortName || team.name).slice(0, 3).toUpperCase()}
                      </span>
                      <div>
                        <h3>{team.name}</h3>
                        <p>
                          {team.shortName || team.slug}
                          {registration.status !== 'APPROVED' ? (
                            <Badge tone="warning">{registration.status.toLowerCase()}</Badge>
                          ) : null}
                        </p>
                      </div>
                    </div>
                    <div className="team-card-squad">
                      <div>
                        <strong>{playerCount}</strong>
                        <span>
                          {playerCount === 1 ? 'player' : 'players'}
                          {squadTarget ? ` of ${squadTarget}` : ''}
                        </span>
                      </div>
                      {squadTarget ? (
                        <div
                          className="team-card-squad__bar"
                          role="progressbar"
                          aria-valuemin={0}
                          aria-valuemax={squadTarget}
                          aria-valuenow={Math.min(playerCount, squadTarget)}
                          aria-label={`${team.name} squad size`}
                        >
                          <span
                            style={{
                              width: `${Math.min(100, (playerCount / squadTarget) * 100)}%`,
                            }}
                          />
                        </div>
                      ) : null}
                    </div>
                    <div className="team-management-card__actions">
                      <Link
                        className="ps-button ps-button--primary ps-button--sm"
                        href={`/dashboard/tournaments/${tournamentId}/teams/${team.id}`}
                      >
                        {playerCount ? 'Manage squad' : '+ Add players'}
                      </Link>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busy}
                        onClick={() => {
                          const full = teams.find((entry) => entry.id === team.id) ?? team;
                          setEditingTeam(full);
                          setEditTeamName(full.name);
                          setEditTeamShort(full.shortName ?? '');
                          setEditTeamColor(colorOf(full));
                        }}
                      >
                        ✎ Edit
                      </Button>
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
                        className="team-card-remove"
                        disabled={busy}
                        onClick={() => setRemovingRegistration(registration)}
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

      <div className="setup-next-action">
        <div>
          <span>Next step</span>
          <strong>
            {activeRegistrations.length < 2
              ? `Add ${2 - activeRegistrations.length} more team${activeRegistrations.length === 1 ? '' : 's'} to start scheduling matches.`
              : teamsWithoutPlayers.length
                ? `${teamsWithoutPlayers.map((registration) => registration.team.name).join(', ')} ${teamsWithoutPlayers.length === 1 ? 'has' : 'have'} no players yet.`
                : 'Every team has a squad. Schedule the matches next.'}
          </strong>
        </div>
        {activeRegistrations.length >= 2 ? (
          <Link
            className="ps-button ps-button--primary ps-button--md"
            href={
              teamsWithoutPlayers[0]
                ? `/dashboard/tournaments/${tournamentId}/teams/${teamsWithoutPlayers[0].team.id}`
                : `/dashboard/tournaments/${tournamentId}/fixtures`
            }
          >
            {teamsWithoutPlayers[0]
              ? `Add players to ${teamsWithoutPlayers[0].team.name}`
              : 'Create fixtures'}
          </Link>
        ) : null}
      </div>
      <Modal
        open={Boolean(editingTeam)}
        onOpenChange={(open) => {
          if (!open) setEditingTeam(null);
        }}
        title={editingTeam ? `Edit ${editingTeam.name}` : 'Edit team'}
        description="Changes show everywhere this team appears."
      >
        <form className="ps-form-stack" onSubmit={(event) => void saveTeamEdit(event)}>
          <Input
            label="Team name"
            value={editTeamName}
            onChange={(event) => setEditTeamName(event.target.value)}
            required
          />
          <Input
            label="Short name"
            value={editTeamShort}
            maxLength={40}
            onChange={(event) => setEditTeamShort(event.target.value.toUpperCase())}
            hint="Shown on scoreboards and match cards."
          />
          <fieldset className="color-swatches">
            <legend>Team color</legend>
            <div>
              {PALETTE.map((entry) => (
                <button
                  key={entry}
                  type="button"
                  style={{ background: entry }}
                  aria-label={`Use color ${entry}`}
                  aria-pressed={editTeamColor.toLowerCase() === entry}
                  onClick={() => setEditTeamColor(entry)}
                />
              ))}
              <label className="color-swatches__custom" title="Custom color">
                <input
                  type="color"
                  value={editTeamColor || '#0a8484'}
                  onChange={(event) => setEditTeamColor(event.target.value)}
                  aria-label="Custom team color"
                />
              </label>
            </div>
          </fieldset>
          <div className="squad-modal-actions">
            <Button type="button" variant="ghost" onClick={() => setEditingTeam(null)}>
              Cancel
            </Button>
            <Button type="submit" loading={busy} disabled={!editTeamName.trim()}>
              Save changes
            </Button>
          </div>
        </form>
      </Modal>

      <AlertDialog
        open={Boolean(removingRegistration)}
        onOpenChange={(open) => {
          if (!open) setRemovingRegistration(null);
        }}
        title={
          removingRegistration
            ? `Remove ${removingRegistration.team.name} from ${tournament.name}?`
            : 'Remove team?'
        }
        description="The team leaves this tournament. The team and its players stay in your organization, so you can add it back later."
        footer={
          <>
            <Button variant="ghost" onClick={() => setRemovingRegistration(null)}>
              Keep team
            </Button>
            <Button
              variant="danger"
              loading={busy}
              onClick={() => {
                const registration = removingRegistration;
                setRemovingRegistration(null);
                if (registration) void updateStatus(registration.id, 'WITHDRAWN');
              }}
            >
              Remove team
            </Button>
          </>
        }
      >
        {null}
      </AlertDialog>
    </OrganizerDashboardShell>
  );
}
