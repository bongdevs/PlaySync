'use client';

import {
  AlertDialog,
  Breadcrumb,
  Button,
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
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  PencilIcon,
  PlusIcon,
  SearchIcon,
  TrashIcon,
  UsersIcon,
} from './team-icons';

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

type RosterEntry = {
  id: string;
  isCaptain?: boolean;
  team: { id: string };
  player?: { displayName: string };
};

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
  const [adding, setAdding] = useState<'new' | 'existing' | null>(null);
  const [query, setQuery] = useState('');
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
      setAdding(null);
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

  const totalPlayers = activeRegistrations.reduce(
    (sum, registration) => sum + (rosterCounts.get(registration.team.id) ?? 0),
    0,
  );
  const readyCount = activeRegistrations.filter(
    (registration) => (rosterCounts.get(registration.team.id) ?? 0) >= squadTarget,
  ).length;
  const captainOf = (teamId: string) =>
    roster.find((entry) => entry.team.id === teamId && entry.isCaptain)?.player?.displayName;
  const term = query.trim().toLowerCase();
  const shownRegistrations = activeRegistrations.filter(
    ({ team }) => !term || `${team.name} ${team.shortName ?? ''}`.toLowerCase().includes(term),
  );
  const openEditTeam = (team: Team) => {
    const full = teams.find((entry) => entry.id === team.id) ?? team;
    setEditingTeam(full);
    setEditTeamName(full.name);
    setEditTeamShort(full.shortName ?? '');
    setEditTeamColor(colorOf(full));
  };

  return (
    <OrganizerDashboardShell title="Tournament teams">
      <Breadcrumb
        items={[
          { label: 'Tournaments', href: '/dashboard/tournaments' },
          { label: tournament.name, href: `/dashboard/tournaments/${tournamentId}` },
          { label: 'Teams' },
        ]}
      />

      <header className="tw-header">
        <div className="tw-header__main">
          <p className="tw-eyebrow">
            {tournament.name} · {tournament.sport.name}
          </p>
          <h1>Teams</h1>
          <p className="tw-header__lead">
            Add the teams playing in this tournament, then build each squad.
          </p>
        </div>
        <div className="tw-header__actions">
          <Link className="tw-btn tw-btn--quiet" href={`/dashboard/tournaments/${tournamentId}`}>
            <ArrowLeftIcon />
            Overview
          </Link>
          <button type="button" className="tw-btn tw-btn--primary" onClick={() => setAdding('new')}>
            <PlusIcon />
            Add team
          </button>
        </div>
      </header>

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

      <dl className="tw-stats">
        <div>
          <dt>Teams</dt>
          <dd>{activeRegistrations.length}</dd>
        </div>
        <div>
          <dt>Players</dt>
          <dd>{totalPlayers}</dd>
        </div>
        <div>
          <dt>Full squads</dt>
          <dd>
            {readyCount}
            <small> / {activeRegistrations.length}</small>
          </dd>
        </div>
        <div>
          <dt>Need players</dt>
          <dd className={teamsWithoutPlayers.length ? 'is-warn' : undefined}>
            {activeRegistrations.length - readyCount}
          </dd>
        </div>
      </dl>

      <section className="tw-panel">
        <div className="tw-panel__head">
          <div>
            <h2>Participating teams</h2>
            <p>Open a team to add players, set jersey numbers and pick the captain.</p>
          </div>
          {activeRegistrations.length > 4 ? (
            <label className="tw-search">
              <SearchIcon />
              <input
                type="search"
                placeholder="Search teams"
                aria-label="Search teams"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
            </label>
          ) : null}
        </div>

        {activeRegistrations.length ? (
          <table className="tw-table">
            <thead>
              <tr>
                <th scope="col">Team</th>
                <th scope="col">Squad</th>
                <th scope="col">Captain</th>
                <th scope="col">Status</th>
                <th scope="col">
                  <span className="ps-visually-hidden">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {shownRegistrations.map((registration) => {
                const team = registration.team;
                const playerCount = rosterCounts.get(team.id) ?? 0;
                const squadHref = `/dashboard/tournaments/${tournamentId}/teams/${team.id}`;
                const captain = captainOf(team.id);
                const pending = registration.status !== 'APPROVED';
                const missing = Math.max(0, squadTarget - playerCount);
                return (
                  <tr key={registration.id}>
                    <td data-label="Team">
                      <div className="tw-team">
                        <span
                          className="tw-team__badge"
                          style={{ background: colorOf(team) }}
                          aria-hidden="true"
                        >
                          {(team.shortName || team.name).slice(0, 3).toUpperCase()}
                        </span>
                        <div>
                          <Link className="tw-team__name" href={squadHref}>
                            {team.name}
                          </Link>
                          <small>{team.shortName || team.slug}</small>
                        </div>
                      </div>
                    </td>
                    <td data-label="Squad">
                      <div className="tw-progress">
                        <span>
                          <b>{playerCount}</b> / {squadTarget}
                        </span>
                        <div
                          className="tw-progress__bar"
                          role="progressbar"
                          aria-valuemin={0}
                          aria-valuemax={squadTarget}
                          aria-valuenow={Math.min(playerCount, squadTarget)}
                          aria-label={`${team.name} squad size`}
                        >
                          <i
                            style={{
                              width: `${Math.min(100, (playerCount / squadTarget) * 100)}%`,
                            }}
                          />
                        </div>
                      </div>
                    </td>
                    <td data-label="Captain">
                      {captain ?? <span className="tw-muted">Not set</span>}
                    </td>
                    <td data-label="Status">
                      {pending ? (
                        <span className="tw-status tw-status--info">Pending approval</span>
                      ) : missing ? (
                        <span className="tw-status tw-status--warn">
                          {playerCount ? `${missing} more needed` : 'No players'}
                        </span>
                      ) : (
                        <span className="tw-status tw-status--ok">Squad ready</span>
                      )}
                    </td>
                    <td className="tw-table__actions">
                      {pending ? (
                        <button
                          type="button"
                          className="tw-btn tw-btn--secondary tw-btn--sm"
                          disabled={busy}
                          onClick={() => void updateStatus(registration.id, 'APPROVED')}
                        >
                          Approve
                        </button>
                      ) : null}
                      <Link className="tw-btn tw-btn--secondary tw-btn--sm" href={squadHref}>
                        {playerCount ? 'Manage squad' : 'Add players'}
                        <ArrowRightIcon />
                      </Link>
                      <button
                        type="button"
                        className="tw-icon-btn"
                        disabled={busy}
                        onClick={() => openEditTeam(team)}
                        aria-label={`Edit ${team.name}`}
                        title="Edit team"
                      >
                        <PencilIcon />
                      </button>
                      <button
                        type="button"
                        className="tw-icon-btn tw-icon-btn--danger"
                        disabled={busy}
                        onClick={() => setRemovingRegistration(registration)}
                        aria-label={`Remove ${team.name} from the tournament`}
                        title="Remove from tournament"
                      >
                        <TrashIcon />
                      </button>
                    </td>
                  </tr>
                );
              })}
              {!shownRegistrations.length ? (
                <tr>
                  <td colSpan={5} className="tw-table__empty">
                    No team matches “{query.trim()}”.
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        ) : (
          <div className="tw-empty">
            <span className="tw-empty__icon">
              <UsersIcon size={22} />
            </span>
            <strong>No teams yet</strong>
            <p>Add at least two teams to start scheduling matches.</p>
            <button
              type="button"
              className="tw-btn tw-btn--primary"
              onClick={() => setAdding('new')}
            >
              <PlusIcon />
              Add the first team
            </button>
          </div>
        )}
      </section>

      <div className="setup-next-action">
        <div>
          <span>Next step</span>
          <strong>
            {activeRegistrations.length < 2
              ? `Add ${2 - activeRegistrations.length} more team${activeRegistrations.length === 1 ? '' : 's'} to start scheduling matches.`
              : teamsWithoutPlayers.length
                ? `${teamsWithoutPlayers.map((registration) => registration.team.name).join(', ')} ${teamsWithoutPlayers.length === 1 ? 'has' : 'have'} no players yet.`
                : readyCount < activeRegistrations.length
                  ? 'Every team has players. Fill the squads to 11, or schedule the matches now.'
                  : 'Every squad is full. Schedule the matches next.'}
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
        open={Boolean(adding)}
        onOpenChange={(open) => {
          if (!open) setAdding(null);
        }}
        title="Add a team"
        description={`The team joins ${tournament.name} straight away.`}
      >
        {availableTeams.length ? (
          <div className="tw-tabs" role="tablist" aria-label="How to add the team">
            <button
              type="button"
              role="tab"
              aria-selected={adding === 'new'}
              onClick={() => setAdding('new')}
            >
              New team
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={adding === 'existing'}
              onClick={() => setAdding('existing')}
            >
              From your teams <small>{availableTeams.length}</small>
            </button>
          </div>
        ) : null}
        {adding === 'existing' && availableTeams.length ? (
          <form className="ps-form-stack" onSubmit={(event) => void addExisting(event)}>
            <Select
              name="teamId"
              label="Team"
              required
              options={[
                { value: '', label: 'Choose a team' },
                ...availableTeams.map(({ id, name: teamName }) => ({
                  value: id,
                  label: teamName,
                })),
              ]}
              hint="Teams saved in your organization that are not in this tournament."
            />
            <div className="squad-modal-actions">
              <Button type="button" variant="ghost" onClick={() => setAdding(null)}>
                Cancel
              </Button>
              <Button type="submit" loading={busy}>
                Add to tournament
              </Button>
            </div>
          </form>
        ) : (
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
                    : 'A team with this name already exists. Add it from "From your teams" instead.'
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
            <div className="squad-modal-actions">
              <Button type="button" variant="ghost" onClick={() => setAdding(null)}>
                Cancel
              </Button>
              <Button type="submit" loading={busy} disabled={!canCreate}>
                Create and add players
              </Button>
            </div>
          </form>
        )}
      </Modal>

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
