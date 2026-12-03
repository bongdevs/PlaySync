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
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { apiRequest } from '../../../../../lib/api-client';
import type { CurrentUser, Tournament } from '../../../types';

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
};

type Player = {
  id: string;
  displayName: string;
  externalRef?: string | null;
  nationality: string | null;
  playingRoles: string[];
  footballPosition: string | null;
};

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
      return;
    }
    const organizationId = user.activeOrganizationId;
    let cancelled = false;
    setSearching(true);
    const timer = window.setTimeout(() => {
      apiRequest<{ items: Player[] }>(
        apiUrl,
        `/organizations/${organizationId}/players?pageSize=20&search=${encodeURIComponent(term)}`,
      )
        .then((page) => {
          if (!cancelled) setPlayerResults(page.items);
        })
        .catch(() => {
          if (!cancelled) setPlayerResults([]);
        })
        .finally(() => {
          if (!cancelled) setSearching(false);
        });
    }, 300);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [apiUrl, playerQuery, user?.activeOrganizationId]);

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

      <section className="team-squad-hero">
        <div
          className="team-squad-hero__mark"
          style={{ background: team.primaryColor || '#0a8484' }}
          aria-hidden="true"
        >
          {(team.shortName || team.name).slice(0, 3).toUpperCase()}
        </div>
        <div>
          <Badge tone="success">Tournament team</Badge>
          <p className="setup-hero__eyebrow">{tournament.name}</p>
          <h1>{team.name}</h1>
          <p>
            Add players directly to this team. Every player created here is automatically placed in
            this tournament squad.
          </p>
        </div>
        <Link
          className="ps-button ps-button--outline ps-button--md"
          href={`/dashboard/tournaments/${tournamentId}/teams`}
        >
          All teams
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
      {notice ? (
        <p className="form-notice form-notice--success" role="status">
          {notice}
        </p>
      ) : null}

      <div className="squad-layout">
        <Card
          title="Add a new player"
          description={`Create a player directly inside ${team.name}.`}
          className="setup-form-card"
        >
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
            <Button
              type="submit"
              loading={busy}
              disabled={!newName.trim() || nameTaken || Boolean(newJerseyOwner)}
            >
              Create and add to squad
            </Button>
          </form>
          <details className="existing-player-disclosure" open={Boolean(playerQuery)}>
            <summary>Add an existing player</summary>
            <div className="ps-form-stack">
              <Input
                label="Find a player"
                type="search"
                placeholder="Name or player ID, e.g. P-bb471dfb"
                value={playerQuery}
                onChange={(event) => setPlayerQuery(event.target.value)}
                hint={
                  availablePlayers.length
                    ? `${availablePlayers.length} players in your organization are not in this squad.`
                    : 'Every player in your organization is already in this squad.'
                }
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
                  ) : playerResults?.length ? (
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
                              <em>In squad</em>
                            ) : elsewhere ? (
                              <em title="A player can only be in one team per tournament">
                                In {elsewhere.team.name}
                              </em>
                            ) : (
                              <Button
                                size="sm"
                                loading={busy}
                                disabled={Boolean(existingJerseyOwner)}
                                onClick={() => void quickAdd(player)}
                              >
                                + Add
                              </Button>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  ) : (
                    <p>
                      No player found for “{playerQuery.trim()}”. Create them with the form above.
                    </p>
                  )}
                </div>
              ) : null}
            </div>
          </details>
        </Card>

        <div className="squad-directory">
          <div className="setup-directory__heading">
            <div>
              <span>
                {roster.length} squad member{roster.length === 1 ? '' : 's'}
              </span>
              <h2>Player squad</h2>
              <p>Search, sort and edit the players in this team for {tournament.name}.</p>
            </div>
          </div>
          {roster.length ? (
            <>
              <div className="squad-toolbar">
                <Input
                  label="Search players"
                  hideLabel
                  type="search"
                  placeholder="Search by name or jersey"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                />
                <Select
                  label="Sort players"
                  hideLabel
                  value={sortBy}
                  onChange={(event) => setSortBy(event.target.value as 'jersey' | 'name' | 'role')}
                  options={[
                    { value: 'jersey', label: 'Sort: Jersey no.' },
                    { value: 'name', label: 'Sort: Name' },
                    { value: 'role', label: 'Sort: Role' },
                  ]}
                />
              </div>
              <div className="squad-filters" role="group" aria-label="Filter by role">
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
              {shownRoster.length ? (
                <div className="squad-list">
                  {shownRoster.map((entry) => {
                    const roleKey = roleKeyOf(entry);
                    const jersey = jerseyOf(entry);
                    return (
                      <article className="squad-card" key={entry.id}>
                        <span className="squad-card__number" aria-hidden="true">
                          {jersey ?? initials(entry.player.displayName)}
                        </span>
                        <div className="squad-card__identity">
                          <strong>
                            {entry.player.displayName}
                            {entry.isCaptain ? (
                              <em className="squad-tag squad-tag--c" title="Captain">
                                C
                              </em>
                            ) : null}
                            {entry.isViceCaptain ? (
                              <em className="squad-tag" title="Vice-captain">
                                VC
                              </em>
                            ) : null}
                            {entry.isWicketkeeper ? (
                              <em className="squad-tag" title="Wicketkeeper">
                                WK
                              </em>
                            ) : null}
                          </strong>
                          <span>
                            {roleKey ? roleText(roleKey) : 'No role set'}
                            {jersey !== null ? ` · #${jersey}` : ' · No jersey'}
                            {entry.player.nationality ? ` · ${entry.player.nationality}` : ''}
                            {' · '}
                            <code className="squad-card__id">{playerCode(entry.player.id)}</code>
                          </span>
                        </div>
                        <div className="squad-card__actions">
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={busy}
                            onClick={() => openEdit(entry)}
                            aria-label={`Edit ${entry.player.displayName}`}
                          >
                            ✎ Edit
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            className="squad-card__remove"
                            disabled={busy}
                            onClick={() => setRemoving(entry)}
                            aria-label={`Remove ${entry.player.displayName}`}
                          >
                            Remove
                          </Button>
                        </div>
                      </article>
                    );
                  })}
                </div>
              ) : (
                <p className="squad-empty-filter">
                  No players match.{' '}
                  <button
                    type="button"
                    onClick={() => {
                      setSearch('');
                      setRoleFilter('ALL');
                    }}
                  >
                    Clear filters
                  </button>
                </p>
              )}
            </>
          ) : (
            <EmptyState
              title={`No players in ${team.name}`}
              description="Use the form to create the first player. The player will be added to this squad automatically."
            />
          )}
        </div>
      </div>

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

      <details className="team-settings-panel">
        <summary>Team details and manager</summary>
        <Card
          title="Team details"
          description="Update the team identity used across fixtures and public pages."
        >
          <form className="team-settings-form" onSubmit={(event) => void saveTeam(event)}>
            <Input name="name" label="Team name" defaultValue={team.name} required />
            <Input name="shortName" label="Short name" defaultValue={team.shortName ?? ''} />
            <Input name="managerName" label="Manager name" defaultValue={team.managerName ?? ''} />
            <Input
              name="managerEmail"
              label="Manager email"
              type="email"
              defaultValue={team.managerEmail ?? ''}
            />
            <Input
              name="primaryColor"
              label="Team color"
              type="color"
              defaultValue={team.primaryColor ?? '#0a8484'}
            />
            <Button type="submit" loading={busy}>
              Save team details
            </Button>
          </form>
        </Card>
      </details>

      {roster.length ? (
        <div className="setup-next-action">
          <div>
            <span>Next step</span>
            <strong>
              {roster.length < 11 && tournament.sport.code === 'cricket'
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
    </OrganizerDashboardShell>
  );
}
