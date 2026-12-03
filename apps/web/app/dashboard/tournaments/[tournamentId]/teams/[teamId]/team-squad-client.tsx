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
import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type CSSProperties,
  type FormEvent,
} from 'react';
import { apiRequest } from '../../../../../lib/api-client';
import type { CurrentUser, Tournament } from '../../../types';
import {
  ArrowLeftIcon,
  PencilIcon,
  PlusIcon,
  SearchIcon,
  SettingsIcon,
  TrashIcon,
  UsersIcon,
} from '../team-icons';

type Team = {
  id: string;
  name: string;
  shortName: string | null;
  slug: string;
  status: string;
  primaryColor: string | null;
  secondaryColor: string | null;
  managerName: string | null;
  managerEmail: string | null;
  logoFileId?: string | null;
};

type Player = {
  id: string;
  displayName: string;
  externalRef?: string | null;
  nationality: string | null;
  playingRoles: string[];
  footballPosition: string | null;
  profilePhotoFileId?: string | null;
  profileId?: string | null;
};

/** A player's own PlaySync profile, found by name or ID such as CR-482193. */
type ProfileHit = {
  id: string;
  code: string;
  displayName: string;
  city: string | null;
  primaryRole: string | null;
  preferredNumber: number | null;
  sport: string;
  organizationPlayerId: string | null;
};

function ImageField({
  label,
  hint,
  done,
  disabled,
  onFile,
}: {
  label: string;
  hint: string;
  done: boolean;
  disabled: boolean;
  onFile: (file: File | undefined) => void;
}) {
  return (
    <div className="image-field">
      <span>
        <strong>{label}</strong>
        <small>{done ? 'Uploaded' : hint}</small>
      </span>
      <label className={done ? 'sponsor-logo-upload is-done' : 'sponsor-logo-upload'}>
        {done ? '✓ Replace' : 'Upload'}
        <input
          type="file"
          hidden
          accept="image/png,image/jpeg,image/webp"
          disabled={disabled}
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = '';
            onFile(file);
          }}
        />
      </label>
    </div>
  );
}

type RosterEntry = {
  id: string;
  jerseyNumber: number | null;
  shirtNumber: string | null;
  roleLabel: string | null;
  isCaptain: boolean;
  isViceCaptain: boolean;
  isWicketkeeper: boolean;
  team: { id: string; name: string };
  player: Player;
};

const cricketRoles = [
  { value: 'BATTER', label: 'Batter' },
  { value: 'BOWLER', label: 'Bowler' },
  { value: 'ALL_ROUNDER', label: 'All-rounder' },
  { value: 'WICKETKEEPER', label: 'Wicketkeeper' },
];

const footballRoles = [
  { value: 'GOALKEEPER', label: 'Goalkeeper' },
  { value: 'DEFENDER', label: 'Defender' },
  { value: 'MIDFIELDER', label: 'Midfielder' },
  { value: 'FORWARD', label: 'Forward' },
];

function initials(value: string): string {
  return value
    .split(/\s+/)
    .map((part) => part[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
}

/** Short, shareable player ID shown in the dashboard: the first 8 characters of the UUID. */
function playerCode(id: string): string {
  return `P-${id.slice(0, 8)}`;
}

function formString(data: FormData, key: string): string {
  const value = data.get(key);
  return typeof value === 'string' ? value : '';
}

export function TeamSquadClient({
  apiUrl,
  tournamentId,
  teamId,
}: {
  apiUrl: string;
  tournamentId: string;
  teamId: string;
}) {
  const [user, setUser] = useState<CurrentUser>();
  const [tournament, setTournament] = useState<Tournament>();
  const [team, setTeam] = useState<Team>();
  const [players, setPlayers] = useState<Player[]>([]);
  const [roster, setRoster] = useState<RosterEntry[]>([]);
  const [busy, setBusy] = useState(false);
  const [adding, setAdding] = useState<'new' | 'existing' | null>(null);
  const [teamSettingsOpen, setTeamSettingsOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [newJersey, setNewJersey] = useState('');
  const [existingJersey, setExistingJersey] = useState('');
  // Squad list tools.
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('ALL');
  const [sortBy, setSortBy] = useState<'jersey' | 'name' | 'role'>('jersey');
  // Edit and remove dialogs.
  const [editing, setEditing] = useState<RosterEntry | null>(null);
  const [editName, setEditName] = useState('');
  const [editJersey, setEditJersey] = useState('');
  const [editRole, setEditRole] = useState('');
  const [editCountry, setEditCountry] = useState('');
  const [editCaptain, setEditCaptain] = useState(false);
  const [editVice, setEditVice] = useState(false);
  const [editKeeper, setEditKeeper] = useState(false);
  const [removing, setRemoving] = useState<RosterEntry | null>(null);
  // Existing-player search by name, player ID or external reference.
  const [playerQuery, setPlayerQuery] = useState('');
  const [playerResults, setPlayerResults] = useState<Player[] | null>(null);
  const [profileResults, setProfileResults] = useState<ProfileHit[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [tournamentRoster, setTournamentRoster] = useState<RosterEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const me = await apiRequest<CurrentUser>(apiUrl, '/auth/me');
      if (!me.activeOrganizationId) throw new Error('Choose an organization first.');
      const base = `/organizations/${me.activeOrganizationId}`;
      const [tournamentData, teamData, playerData, rosterData] = await Promise.all([
        apiRequest<Tournament>(apiUrl, `${base}/tournaments/${tournamentId}`),
        apiRequest<Team>(apiUrl, `${base}/teams/${teamId}`),
        apiRequest<{ items: Player[] }>(apiUrl, `${base}/players?pageSize=100`),
        apiRequest<{ items: RosterEntry[] }>(
          apiUrl,
          `${base}/tournaments/${tournamentId}/roster?pageSize=100`,
        ),
      ]);
      setUser(me);
      setTournament(tournamentData);
      setTeam(teamData);
      setPlayers(playerData.items);
      setRoster(rosterData.items.filter((entry) => entry.team.id === teamId));
      setTournamentRoster(rosterData.items);
      setError('');
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The team squad could not be loaded.');
    } finally {
      setLoading(false);
    }
  }, [apiUrl, teamId, tournamentId]);

  useEffect(() => void load(), [load]);

  useEffect(() => {
    const term = playerQuery.trim();
    if (term.length < 2 || !user?.activeOrganizationId) {
      setPlayerResults(null);
      setProfileResults(null);
      return;
    }
    const sport = tournament?.sport.code === 'football' ? 'football' : 'cricket';
    const organizationId = user.activeOrganizationId;
    let cancelled = false;
    setSearching(true);
    const timer = window.setTimeout(() => {
      void Promise.all([
        apiRequest<{ items: Player[] }>(
          apiUrl,
          `/organizations/${organizationId}/players?pageSize=20&search=${encodeURIComponent(term)}`,
        ).catch(() => ({ items: [] as Player[] })),
        apiRequest<{ items: ProfileHit[] }>(
          apiUrl,
          `/organizations/${organizationId}/player-profiles?sport=${sport}&q=${encodeURIComponent(term)}`,
        ).catch(() => ({ items: [] as ProfileHit[] })),
      ])
        .then(([page, profiles]) => {
          if (cancelled) return;
          // A player already linked to a profile is listed once, under PlaySync players.
          const linked = new Set(profiles.items.map((hit) => hit.id));
          setPlayerResults(
            page.items.filter((player) => !player.profileId || !linked.has(player.profileId)),
          );
          setProfileResults(profiles.items);
        })
        .finally(() => {
          if (!cancelled) setSearching(false);
        });
    }, 300);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [apiUrl, playerQuery, user?.activeOrganizationId, tournament?.sport.code]);

  const rosterPlayerIds = useMemo(() => new Set(roster.map(({ player }) => player.id)), [roster]);
  const availablePlayers = players.filter(({ id }) => !rosterPlayerIds.has(id));
  const roleOptions = tournament?.sport.code === 'football' ? footballRoles : cricketRoles;
  // Role text comes from several places and spellings ("Wicket-Keeper", "BATTER"); show one label.
  const roleText = (value: string) => {
    const key = value.toUpperCase().replace(/[^A-Z]/g, '');
    const known = [...cricketRoles, ...footballRoles].find(
      (option) => option.value.replace(/[^A-Z]/g, '') === key,
    );
    return (
      known?.label ??
      value
        .toLowerCase()
        .replaceAll('_', ' ')
        .replace(/(^|\s)\p{L}/gu, (letter) => letter.toUpperCase())
    );
  };
  const jerseyOwner = (value: string) =>
    value
      ? roster.find((entry) => String(entry.jerseyNumber ?? entry.shirtNumber ?? '') === value)
      : undefined;
  const newJerseyOwner = jerseyOwner(newJersey.trim());
  const existingJerseyOwner = jerseyOwner(existingJersey.trim());
  const nameTaken = newName.trim()
    ? roster.some(
        (entry) => entry.player.displayName.trim().toLowerCase() === newName.trim().toLowerCase(),
      )
    : false;
  const usedNumbers = new Set(
    roster.map((entry) => Number(entry.jerseyNumber ?? entry.shirtNumber ?? -1)),
  );
  let nextFreeJersey = 1;
  while (usedNumbers.has(nextFreeJersey)) nextFreeJersey += 1;

  /** The squad role key for an entry, normalised to the option values. */
  const roleKeyOf = (entry: RosterEntry) => {
    const raw =
      entry.roleLabel || entry.player.footballPosition || entry.player.playingRoles[0] || '';
    const key = raw.toUpperCase().replace(/[^A-Z]/g, '');
    return (
      [...cricketRoles, ...footballRoles].find(
        (option) => option.value.replace(/[^A-Z]/g, '') === key,
      )?.value ?? (raw ? raw.toUpperCase() : '')
    );
  };
  const jerseyOf = (entry: RosterEntry) => entry.jerseyNumber ?? entry.shirtNumber ?? null;
  const roleCounts = new Map<string, number>();
  for (const entry of roster) {
    const key = roleKeyOf(entry) || 'NONE';
    roleCounts.set(key, (roleCounts.get(key) ?? 0) + 1);
  }
  const shownRoster = roster
    .filter((entry) => {
      const query = search.trim().toLowerCase();
      if (
        query &&
        !`${entry.player.displayName} ${jerseyOf(entry) ?? ''}`.toLowerCase().includes(query)
      )
        return false;
      if (roleFilter === 'ALL') return true;
      return (roleKeyOf(entry) || 'NONE') === roleFilter;
    })
    .sort((left, right) => {
      if (sortBy === 'name') return left.player.displayName.localeCompare(right.player.displayName);
      if (sortBy === 'role')
        return (
          roleKeyOf(left).localeCompare(roleKeyOf(right)) ||
          left.player.displayName.localeCompare(right.player.displayName)
        );
      const a = Number(jerseyOf(left) ?? 9999);
      const b = Number(jerseyOf(right) ?? 9999);
      return a - b || left.player.displayName.localeCompare(right.player.displayName);
    });
  const editJerseyOwner = editJersey.trim()
    ? roster.find(
        (entry) => entry.id !== editing?.id && String(jerseyOf(entry) ?? '') === editJersey.trim(),
      )
    : undefined;
  const editCountryInvalid =
    Boolean(editCountry.trim()) && !/^[A-Za-z]{2}$/.test(editCountry.trim());

  function openEdit(entry: RosterEntry) {
    setEditing(entry);
    setEditName(entry.player.displayName);
    setEditJersey(jerseyOf(entry) === null ? '' : String(jerseyOf(entry)));
    setEditRole(roleKeyOf(entry));
    setEditCountry(entry.player.nationality ?? '');
    setEditCaptain(entry.isCaptain);
    setEditVice(entry.isViceCaptain);
    setEditKeeper(entry.isWicketkeeper);
  }

  /** The roster API is an upsert that resets omitted flags, so always send the full entry. */
  function rosterBody(entry: RosterEntry, changes: Partial<Record<string, unknown>> = {}) {
    return {
      teamId,
      playerId: entry.player.id,
      jerseyNumber: entry.jerseyNumber,
      roleLabel: entry.roleLabel,
      isCaptain: entry.isCaptain,
      isViceCaptain: entry.isViceCaptain,
      isWicketkeeper: entry.isWicketkeeper,
      ...changes,
    };
  }

  async function saveEdit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editing || !user?.activeOrganizationId) return;
    const base = `/organizations/${user.activeOrganizationId}`;
    const football = tournament?.sport.code === 'football';
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await apiRequest(apiUrl, `${base}/players/${editing.player.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          displayName: editName.trim(),
          nationality: editCountry.trim() ? editCountry.trim().toUpperCase() : null,
          playingRoles: football ? editing.player.playingRoles : editRole ? [editRole] : [],
          footballPosition: football ? editRole || null : editing.player.footballPosition,
        }),
      });
      // Only one captain and one vice-captain per squad.
      for (const other of roster) {
        if (other.id === editing.id) continue;
        const dropCaptain = editCaptain && other.isCaptain;
        const dropVice = editVice && other.isViceCaptain;
        if (!dropCaptain && !dropVice) continue;
        await apiRequest(apiUrl, `${base}/tournaments/${tournamentId}/roster`, {
          method: 'POST',
          body: JSON.stringify(
            rosterBody(other, {
              ...(dropCaptain ? { isCaptain: false } : {}),
              ...(dropVice ? { isViceCaptain: false } : {}),
            }),
          ),
        });
      }
      await apiRequest(apiUrl, `${base}/tournaments/${tournamentId}/roster`, {
        method: 'POST',
        body: JSON.stringify(
          rosterBody(editing, {
            jerseyNumber: editJersey.trim() ? Number(editJersey) : null,
            roleLabel: editRole || null,
            isCaptain: editCaptain,
            isViceCaptain: editVice && !editCaptain,
            isWicketkeeper: editKeeper,
          }),
        ),
      });
      setNotice(`${editName.trim()} was updated.`);
      setEditing(null);
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The player could not be updated.');
    } finally {
      setBusy(false);
    }
  }

  async function addRosterPlayer(playerId: string, jerseyNumber: string, roleLabel: string) {
    if (!user?.activeOrganizationId) throw new Error('Choose an organization first.');
    await apiRequest(
      apiUrl,
      `/organizations/${user.activeOrganizationId}/tournaments/${tournamentId}/roster`,
      {
        method: 'POST',
        body: JSON.stringify({
          teamId,
          playerId,
          jerseyNumber: jerseyNumber ? Number(jerseyNumber) : null,
          roleLabel: roleLabel || null,
          isWicketkeeper: roleLabel === 'WICKETKEEPER' || roleLabel === 'GOALKEEPER',
        }),
      },
    );
  }

  async function createPlayer(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    if (!user?.activeOrganizationId) return;
    const form = new FormData(event.currentTarget);
    const displayName = formString(form, 'displayName');
    const role = formString(form, 'role');
    const jerseyNumber = formString(form, 'jerseyNumber');
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const player = await apiRequest<Player>(
        apiUrl,
        `/organizations/${user.activeOrganizationId}/players`,
        {
          method: 'POST',
          body: JSON.stringify({
            displayName,
            nationality: form.get('nationality') || null,
            playingRoles: tournament?.sport.code === 'cricket' && role ? [role] : [],
            footballPosition: tournament?.sport.code === 'football' && role ? role : null,
            privacy: { showContact: false, showDateOfBirth: false },
          }),
        },
      );
      await addRosterPlayer(player.id, jerseyNumber, role);
      formElement.reset();
      setNewName('');
      setNewJersey('');
      formElement.querySelector<HTMLInputElement>('input[name="displayName"]')?.focus();
      setNotice(`${displayName} was created and added to ${team?.name ?? 'the squad'}.`);
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The player could not be created.');
    } finally {
      setBusy(false);
    }
  }

  async function quickAdd(player: Player) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const role =
        tournament?.sport.code === 'football'
          ? (player.footballPosition ?? '')
          : (player.playingRoles[0] ?? '');
      await addRosterPlayer(player.id, existingJersey.trim(), role);
      setExistingJersey('');
      setNotice(`${player.displayName} was added to ${team?.name ?? 'the squad'}.`);
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The player could not be added.');
    } finally {
      setBusy(false);
    }
  }

  async function addProfile(hit: ProfileHit) {
    if (!user?.activeOrganizationId) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const added = await apiRequest<{ player: { id: string } }>(
        apiUrl,
        `/organizations/${user.activeOrganizationId}/tournaments/${tournamentId}/roster/profile`,
        {
          method: 'POST',
          body: JSON.stringify({
            teamId,
            profileCode: hit.code,
            jerseyNumber: existingJersey.trim() ? Number(existingJersey) : null,
          }),
        },
      );
      setExistingJersey('');
      // The search result was made before the club had a player for this profile.
      setProfileResults(
        (results) =>
          results?.map((item) =>
            item.id === hit.id ? { ...item, organizationPlayerId: added.player.id } : item,
          ) ?? null,
      );
      setNotice(`${hit.displayName} (${hit.code}) was added to ${team?.name ?? 'the squad'}.`);
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The player could not be added.');
    } finally {
      setBusy(false);
    }
  }

  async function removePlayer(entry: RosterEntry) {
    if (!user?.activeOrganizationId) return;
    setRemoving(null);
    setBusy(true);
    setError('');
    try {
      await apiRequest(
        apiUrl,
        `/organizations/${user.activeOrganizationId}/tournaments/${tournamentId}/roster/${entry.id}`,
        { method: 'DELETE', body: '{}' },
      );
      setNotice(`${entry.player.displayName} was removed from the squad.`);
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The player could not be removed.');
    } finally {
      setBusy(false);
    }
  }

  /** Team logo and player photos: used on public pages and the live broadcast graphics. */
  async function uploadImage(kind: 'logo' | 'photo', file: File | undefined, playerId?: string) {
    if (!file || !user?.activeOrganizationId) return;
    const data = new FormData();
    data.set('file', file);
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const base = `/organizations/${user.activeOrganizationId}`;
      await apiRequest(
        apiUrl,
        kind === 'logo' ? `${base}/teams/${teamId}/logo` : `${base}/players/${playerId}/photo`,
        { method: 'POST', body: data },
      );
      setNotice(kind === 'logo' ? 'Team logo updated.' : 'Player photo updated.');
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The image could not be uploaded.');
    } finally {
      setBusy(false);
    }
  }

  async function saveTeam(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!user?.activeOrganizationId) return;
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError('');
    try {
      await apiRequest(apiUrl, `/organizations/${user.activeOrganizationId}/teams/${teamId}`, {
        method: 'PATCH',
        body: JSON.stringify({
          name: form.get('name'),
          shortName: form.get('shortName') || null,
          managerName: form.get('managerName') || null,
          managerEmail: form.get('managerEmail') || null,
          primaryColor: form.get('primaryColor') || null,
        }),
      });
      setTeamSettingsOpen(false);
      setNotice('Team details updated.');
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Team details could not be updated.');
    } finally {
      setBusy(false);
    }
  }

  if (loading || !user || !tournament || !team) {
    return (
      <OrganizerDashboardShell title="Team squad">
        {error ? <p className="form-notice form-notice--error">{error}</p> : <Skeleton lines={8} />}
      </OrganizerDashboardShell>
    );
  }

  const squadTarget = 11;
  const captain = roster.find((entry) => entry.isCaptain);
  const viceCaptain = roster.find((entry) => entry.isViceCaptain);
  const teamColor = team.primaryColor || '#0a8484';

  return (
    <OrganizerDashboardShell title={`${team.name} squad`}>
      <Breadcrumb
        items={[
          { label: 'Tournaments', href: '/dashboard/tournaments' },
          { label: tournament.name, href: `/dashboard/tournaments/${tournamentId}` },
          { label: 'Teams', href: `/dashboard/tournaments/${tournamentId}/teams` },
          { label: team.name },
        ]}
      />

      <header
        className="tw-header tw-header--team"
        style={{ '--tw-team': teamColor } as CSSProperties}
      >
        <span className="tw-header__badge" aria-hidden="true">
          {(team.shortName || team.name).slice(0, 3).toUpperCase()}
        </span>
        <div className="tw-header__main">
          <p className="tw-eyebrow">{tournament.name} · Squad</p>
          <h1>{team.name}</h1>
          <p className="tw-header__meta">
            {team.shortName ? <span>{team.shortName}</span> : null}
            <span>
              {roster.length} player{roster.length === 1 ? '' : 's'}
            </span>
            {team.managerName ? <span>Manager: {team.managerName}</span> : null}
          </p>
        </div>
        <div className="tw-header__actions">
          <Link
            className="tw-btn tw-btn--quiet"
            href={`/dashboard/tournaments/${tournamentId}/teams`}
          >
            <ArrowLeftIcon />
            All teams
          </Link>
          <button
            type="button"
            className="tw-btn tw-btn--secondary"
            onClick={() => setTeamSettingsOpen(true)}
          >
            <SettingsIcon />
            Team settings
          </button>
          <button type="button" className="tw-btn tw-btn--primary" onClick={() => setAdding('new')}>
            <PlusIcon />
            Add player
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
        <li className="is-complete">
          <span>2</span>
          <div>
            <strong>Teams</strong>
            <small>{team.name} selected</small>
          </div>
        </li>
        <li className="is-current">
          <span>3</span>
          <div>
            <strong>Players</strong>
            <small>Build this squad</small>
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
      {notice && !adding ? (
        <p className="form-notice form-notice--success" role="status">
          {notice}
        </p>
      ) : null}

      <dl className="tw-stats">
        <div>
          <dt>Squad size</dt>
          <dd>
            {roster.length}
            <small> / {squadTarget}</small>
          </dd>
        </div>
        <div>
          <dt>Captain</dt>
          <dd className="tw-stats__text">
            {captain ? captain.player.displayName : <span className="tw-muted">Not set</span>}
          </dd>
        </div>
        <div>
          <dt>Vice-captain</dt>
          <dd className="tw-stats__text">
            {viceCaptain ? (
              viceCaptain.player.displayName
            ) : (
              <span className="tw-muted">Not set</span>
            )}
          </dd>
        </div>
        <div>
          <dt>Roles</dt>
          <dd className="tw-stats__roles">
            {roleOptions.map((option) => (
              <span key={option.value} title={option.label}>
                {option.label.replace('Wicketkeeper', 'Keeper')}{' '}
                <b>{roleCounts.get(option.value) ?? 0}</b>
              </span>
            ))}
          </dd>
        </div>
      </dl>

      <section className="tw-panel">
        <div className="tw-panel__head">
          <div>
            <h2>Players</h2>
            <p>Edit a player to change jersey, role, captain or vice-captain.</p>
          </div>
          {roster.length ? (
            <div className="tw-toolbar">
              <label className="tw-search">
                <SearchIcon />
                <input
                  type="search"
                  placeholder="Name or jersey"
                  aria-label="Search players"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                />
              </label>
              <select
                className="tw-select"
                aria-label="Sort players"
                value={sortBy}
                onChange={(event) => setSortBy(event.target.value as 'jersey' | 'name' | 'role')}
              >
                <option value="jersey">Sort by jersey</option>
                <option value="name">Sort by name</option>
                <option value="role">Sort by role</option>
              </select>
            </div>
          ) : null}
        </div>

        {roster.length ? (
          <>
            <div className="tw-segments" role="group" aria-label="Filter by role">
              {[
                { value: 'ALL', label: 'All', count: roster.length },
                ...roleOptions.map((option) => ({
                  value: option.value,
                  label: option.label,
                  count: roleCounts.get(option.value) ?? 0,
                })),
                ...(roleCounts.get('NONE')
                  ? [{ value: 'NONE', label: 'No role', count: roleCounts.get('NONE') ?? 0 }]
                  : []),
              ].map((option) => (
                <button
                  key={option.value}
                  type="button"
                  aria-pressed={roleFilter === option.value}
                  disabled={option.value !== 'ALL' && !option.count}
                  onClick={() => setRoleFilter(option.value)}
                >
                  {option.label}
                  <small>{option.count}</small>
                </button>
              ))}
            </div>
            <table className="tw-table tw-table--squad">
              <thead>
                <tr>
                  <th scope="col" className="tw-table__num">
                    #
                  </th>
                  <th scope="col">Player</th>
                  <th scope="col">Role</th>
                  <th scope="col">Country</th>
                  <th scope="col">Player ID</th>
                  <th scope="col">
                    <span className="ps-visually-hidden">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {shownRoster.map((entry) => {
                  const roleKey = roleKeyOf(entry);
                  const jersey = jerseyOf(entry);
                  return (
                    <tr key={entry.id}>
                      <td className="tw-table__num" data-label="Jersey">
                        {jersey !== null ? (
                          <span className="tw-jersey">{jersey}</span>
                        ) : (
                          <span className="tw-jersey tw-jersey--empty" title="No jersey number">
                            –
                          </span>
                        )}
                      </td>
                      <td data-label="Player">
                        <div className="tw-player">
                          <span className="tw-player__avatar" aria-hidden="true">
                            {initials(entry.player.displayName)}
                          </span>
                          <strong>{entry.player.displayName}</strong>
                          {entry.isCaptain ? (
                            <em className="tw-tag tw-tag--captain" title="Captain">
                              C
                            </em>
                          ) : null}
                          {entry.isViceCaptain ? (
                            <em className="tw-tag" title="Vice-captain">
                              VC
                            </em>
                          ) : null}
                          {entry.isWicketkeeper ? (
                            <em className="tw-tag" title="Wicketkeeper">
                              WK
                            </em>
                          ) : null}
                        </div>
                        <small className="tw-player__meta">
                          {[
                            roleKey ? roleText(roleKey) : 'No role',
                            entry.player.nationality,
                            playerCode(entry.player.id),
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </small>
                      </td>
                      <td data-label="Role">
                        {roleKey ? (
                          <span className="tw-role">{roleText(roleKey)}</span>
                        ) : (
                          <span className="tw-muted">Not set</span>
                        )}
                      </td>
                      <td data-label="Country">
                        {entry.player.nationality ?? <span className="tw-muted">—</span>}
                      </td>
                      <td data-label="Player ID">
                        <code className="tw-code" title="Use this ID to find the player">
                          {playerCode(entry.player.id)}
                        </code>
                      </td>
                      <td className="tw-table__actions">
                        <button
                          type="button"
                          className="tw-btn tw-btn--secondary tw-btn--sm"
                          disabled={busy}
                          onClick={() => openEdit(entry)}
                          aria-label={`Edit ${entry.player.displayName}`}
                        >
                          <PencilIcon />
                          Edit
                        </button>
                        <button
                          type="button"
                          className="tw-icon-btn tw-icon-btn--danger"
                          disabled={busy}
                          onClick={() => setRemoving(entry)}
                          aria-label={`Remove ${entry.player.displayName}`}
                          title="Remove from squad"
                        >
                          <TrashIcon />
                        </button>
                      </td>
                    </tr>
                  );
                })}
                {!shownRoster.length ? (
                  <tr>
                    <td colSpan={6} className="tw-table__empty">
                      No players match.{' '}
                      <button
                        type="button"
                        className="tw-link"
                        onClick={() => {
                          setSearch('');
                          setRoleFilter('ALL');
                        }}
                      >
                        Clear filters
                      </button>
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </>
        ) : (
          <div className="tw-empty">
            <span className="tw-empty__icon">
              <UsersIcon size={22} />
            </span>
            <strong>No players in {team.name} yet</strong>
            <p>Create new players or add existing ones by name or player ID.</p>
            <div className="tw-empty__actions">
              <button
                type="button"
                className="tw-btn tw-btn--primary"
                onClick={() => setAdding('new')}
              >
                <PlusIcon />
                Add player
              </button>
              {availablePlayers.length ? (
                <button
                  type="button"
                  className="tw-btn tw-btn--secondary"
                  onClick={() => setAdding('existing')}
                >
                  <SearchIcon />
                  Find existing player
                </button>
              ) : null}
            </div>
          </div>
        )}
      </section>

      {roster.length ? (
        <div className="setup-next-action">
          <div>
            <span>Next step</span>
            <strong>
              {roster.length < squadTarget && tournament.sport.code === 'cricket'
                ? `${roster.length} players so far. Most cricket squads have 11 or more.`
                : `${team.name} is ready. Check the other squads, then schedule matches.`}
            </strong>
          </div>
          <div className="component-row">
            <Link
              className="ps-button ps-button--outline ps-button--md"
              href={`/dashboard/tournaments/${tournamentId}/teams`}
            >
              All teams
            </Link>
            <Link
              className="ps-button ps-button--primary ps-button--md"
              href={`/dashboard/tournaments/${tournamentId}/fixtures`}
            >
              Create fixtures
            </Link>
          </div>
        </div>
      ) : null}

      <Modal
        open={Boolean(adding)}
        onOpenChange={(open) => {
          if (!open) {
            setAdding(null);
            setPlayerQuery('');
          }
        }}
        title={`Add players to ${team.name}`}
        description="Add several players in a row. The window stays open until you close it."
      >
        <div className="tw-tabs" role="tablist" aria-label="How to add the player">
          <button
            type="button"
            role="tab"
            aria-selected={adding === 'new'}
            onClick={() => setAdding('new')}
          >
            New player
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={adding === 'existing'}
            onClick={() => setAdding('existing')}
          >
            Existing player <small>{availablePlayers.length}</small>
          </button>
        </div>
        {notice && adding ? (
          <p className="form-notice form-notice--success" role="status">
            {notice}
          </p>
        ) : null}
        {adding === 'existing' ? (
          <div className="ps-form-stack">
            <Input
              label="Find a player"
              type="search"
              placeholder="Name, player ID or PlaySync ID, e.g. CR-482193"
              value={playerQuery}
              onChange={(event) => setPlayerQuery(event.target.value)}
              hint={
                availablePlayers.length
                  ? `${availablePlayers.length} players in your organization are not in this squad.`
                  : 'Every player in your organization is already in this squad.'
              }
              autoFocus
            />
            <Input
              label="Jersey no. (optional)"
              type="number"
              min={0}
              max={999}
              value={existingJersey}
              onChange={(event) => setExistingJersey(event.target.value)}
              placeholder={String(nextFreeJersey)}
              error={
                existingJerseyOwner
                  ? `Taken by ${existingJerseyOwner.player.displayName}`
                  : undefined
              }
            />
            {playerQuery.trim().length >= 2 ? (
              <div className="player-results" aria-live="polite">
                {searching && !playerResults ? (
                  <p>Searching…</p>
                ) : playerResults?.length || profileResults?.length ? (
                  <>
                    {profileResults?.length ? (
                      <>
                        <h3 className="player-results__title">PlaySync players</h3>
                        <ul>
                          {profileResults.map((hit) => {
                            const inThisSquad = hit.organizationPlayerId
                              ? rosterPlayerIds.has(hit.organizationPlayerId)
                              : false;
                            const elsewhere = hit.organizationPlayerId
                              ? tournamentRoster.find(
                                  (entry) =>
                                    entry.player.id === hit.organizationPlayerId &&
                                    entry.team.id !== teamId,
                                )
                              : undefined;
                            return (
                              <li key={hit.id}>
                                <span
                                  className="player-results__avatar player-results__avatar--profile"
                                  aria-hidden="true"
                                >
                                  {initials(hit.displayName)}
                                </span>
                                <div>
                                  <strong>{hit.displayName}</strong>
                                  <small>
                                    <b className="player-results__code">{hit.code}</b>
                                    {hit.primaryRole ? ` · ${roleText(hit.primaryRole)}` : ''}
                                    {hit.city ? ` · ${hit.city}` : ''}
                                  </small>
                                </div>
                                {inThisSquad ? (
                                  <em>In this squad</em>
                                ) : elsewhere ? (
                                  <em title="A player can only be in one team per tournament">
                                    In {elsewhere.team.name}
                                  </em>
                                ) : (
                                  <button
                                    type="button"
                                    className="tw-btn tw-btn--primary tw-btn--sm"
                                    disabled={busy || Boolean(existingJerseyOwner)}
                                    onClick={() => void addProfile(hit)}
                                  >
                                    <PlusIcon />
                                    Add
                                  </button>
                                )}
                              </li>
                            );
                          })}
                        </ul>
                      </>
                    ) : null}
                    {playerResults?.length ? (
                      <>
                        {profileResults?.length ? (
                          <h3 className="player-results__title">Your organization's players</h3>
                        ) : null}
                        <ul>
                          {playerResults.map((player) => {
                            const inThisSquad = rosterPlayerIds.has(player.id);
                            const elsewhere = tournamentRoster.find(
                              (entry) => entry.player.id === player.id && entry.team.id !== teamId,
                            );
                            return (
                              <li key={player.id}>
                                <span className="player-results__avatar" aria-hidden="true">
                                  {initials(player.displayName)}
                                </span>
                                <div>
                                  <strong>{player.displayName}</strong>
                                  <small>
                                    {playerCode(player.id)}
                                    {player.externalRef ? ` · ${player.externalRef}` : ''}
                                    {player.playingRoles[0]
                                      ? ` · ${roleText(player.playingRoles[0])}`
                                      : ''}
                                  </small>
                                </div>
                                {inThisSquad ? (
                                  <em>In this squad</em>
                                ) : elsewhere ? (
                                  <em title="A player can only be in one team per tournament">
                                    In {elsewhere.team.name}
                                  </em>
                                ) : (
                                  <button
                                    type="button"
                                    className="tw-btn tw-btn--primary tw-btn--sm"
                                    disabled={busy || Boolean(existingJerseyOwner)}
                                    onClick={() => void quickAdd(player)}
                                  >
                                    <PlusIcon />
                                    Add
                                  </button>
                                )}
                              </li>
                            );
                          })}
                        </ul>
                      </>
                    ) : null}
                  </>
                ) : (
                  <p>
                    No player found for “{playerQuery.trim()}”.{' '}
                    <button type="button" className="tw-link" onClick={() => setAdding('new')}>
                      Create a new player
                    </button>
                  </p>
                )}
              </div>
            ) : null}
          </div>
        ) : (
          <form className="ps-form-stack" onSubmit={(event) => void createPlayer(event)}>
            <Input
              name="displayName"
              label="Player name"
              placeholder="Full display name"
              value={newName}
              onChange={(event) => setNewName(event.target.value)}
              error={nameTaken ? 'This player is already in the squad.' : undefined}
              required
              autoFocus
            />
            <div className="compact-field-row">
              <Input
                name="jerseyNumber"
                label="Jersey no."
                type="number"
                min={0}
                max={999}
                value={newJersey}
                onChange={(event) => setNewJersey(event.target.value)}
                placeholder={String(nextFreeJersey)}
                error={newJerseyOwner ? `Taken by ${newJerseyOwner.player.displayName}` : undefined}
              />
              <Input
                name="nationality"
                label="Country"
                placeholder="BD"
                minLength={2}
                maxLength={2}
              />
            </div>
            <Select
              name="role"
              label="Playing role"
              options={[{ value: '', label: 'Choose a role' }, ...roleOptions]}
            />
            <div className="squad-modal-actions">
              <Button type="button" variant="ghost" onClick={() => setAdding(null)}>
                Done
              </Button>
              <Button
                type="submit"
                loading={busy}
                disabled={!newName.trim() || nameTaken || Boolean(newJerseyOwner)}
              >
                Add to squad
              </Button>
            </div>
          </form>
        )}
      </Modal>

      <Modal
        open={Boolean(editing)}
        onOpenChange={(open) => {
          if (!open) setEditing(null);
        }}
        title={editing ? `Edit ${editing.player.displayName}` : 'Edit player'}
        description="Changes apply to this squad and the player's profile."
      >
        <form className="ps-form-stack" onSubmit={(event) => void saveEdit(event)}>
          <Input
            label="Player name"
            value={editName}
            onChange={(event) => setEditName(event.target.value)}
            required
          />
          <div className="compact-field-row">
            <Input
              label="Jersey no."
              type="number"
              min={0}
              max={999}
              value={editJersey}
              onChange={(event) => setEditJersey(event.target.value)}
              error={editJerseyOwner ? `Taken by ${editJerseyOwner.player.displayName}` : undefined}
            />
            <Input
              label="Country"
              placeholder="BD"
              maxLength={2}
              value={editCountry}
              onChange={(event) => setEditCountry(event.target.value.toUpperCase())}
              error={editCountryInvalid ? 'Use a 2-letter code, e.g. BD' : undefined}
            />
          </div>
          {editing ? (
            <ImageField
              label="Player photo"
              hint="Head and shoulders, shown on broadcast graphics."
              done={Boolean(
                roster.find((entry) => entry.id === editing.id)?.player.profilePhotoFileId,
              )}
              disabled={busy}
              onFile={(file) => void uploadImage('photo', file, editing.player.id)}
            />
          ) : null}
          <Select
            label="Playing role"
            value={editRole}
            onChange={(event) => setEditRole(event.target.value)}
            options={[{ value: '', label: 'No role' }, ...roleOptions]}
          />
          <fieldset className="squad-flags">
            <legend>Squad duties</legend>
            <label>
              <input
                type="checkbox"
                checked={editCaptain}
                onChange={(event) => {
                  setEditCaptain(event.target.checked);
                  if (event.target.checked) setEditVice(false);
                }}
              />
              Captain
            </label>
            <label>
              <input
                type="checkbox"
                checked={editVice}
                onChange={(event) => {
                  setEditVice(event.target.checked);
                  if (event.target.checked) setEditCaptain(false);
                }}
              />
              Vice-captain
            </label>
            {tournament.sport.code === 'cricket' ? (
              <label>
                <input
                  type="checkbox"
                  checked={editKeeper}
                  onChange={(event) => setEditKeeper(event.target.checked)}
                />
                Wicketkeeper
              </label>
            ) : null}
          </fieldset>
          <div className="squad-modal-actions">
            <Button type="button" variant="ghost" onClick={() => setEditing(null)}>
              Cancel
            </Button>
            <Button
              type="submit"
              loading={busy}
              disabled={!editName.trim() || Boolean(editJerseyOwner) || editCountryInvalid}
            >
              Save changes
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={teamSettingsOpen}
        onOpenChange={setTeamSettingsOpen}
        title="Team settings"
        description="The team identity used across fixtures and public pages."
      >
        <form className="ps-form-stack" onSubmit={(event) => void saveTeam(event)}>
          <div className="compact-field-row">
            <Input name="name" label="Team name" defaultValue={team.name} required />
            <Input name="shortName" label="Short name" defaultValue={team.shortName ?? ''} />
          </div>
          <div className="compact-field-row">
            <Input name="managerName" label="Manager name" defaultValue={team.managerName ?? ''} />
            <Input
              name="managerEmail"
              label="Manager email"
              type="email"
              defaultValue={team.managerEmail ?? ''}
            />
          </div>
          <Input name="primaryColor" label="Team color" type="color" defaultValue={teamColor} />
          <ImageField
            label="Team logo"
            hint="Square PNG with a transparent background looks best."
            done={Boolean(team.logoFileId)}
            disabled={busy}
            onFile={(file) => void uploadImage('logo', file)}
          />
          <div className="squad-modal-actions">
            <Button type="button" variant="ghost" onClick={() => setTeamSettingsOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={busy}>
              Save team
            </Button>
          </div>
        </form>
      </Modal>

      <AlertDialog
        open={Boolean(removing)}
        onOpenChange={(open) => {
          if (!open) setRemoving(null);
        }}
        title={removing ? `Remove ${removing.player.displayName}?` : 'Remove player?'}
        description="The player leaves this squad. Their profile and past statistics stay."
        footer={
          <>
            <Button variant="ghost" onClick={() => setRemoving(null)}>
              Keep player
            </Button>
            <Button
              variant="danger"
              loading={busy}
              onClick={() => {
                if (removing) void removePlayer(removing);
              }}
            >
              Remove from squad
            </Button>
          </>
        }
      >
        {null}
      </AlertDialog>
    </OrganizerDashboardShell>
  );
}
