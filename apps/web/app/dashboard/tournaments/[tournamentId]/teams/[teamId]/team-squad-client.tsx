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
      setError('');
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The team squad could not be loaded.');
    } finally {
      setLoading(false);
    }
  }, [apiUrl, teamId, tournamentId]);

  useEffect(() => void load(), [load]);

  const rosterPlayerIds = useMemo(() => new Set(roster.map(({ player }) => player.id)), [roster]);
  const availablePlayers = players.filter(({ id }) => !rosterPlayerIds.has(id));
  const roleOptions = tournament?.sport.code === 'football' ? footballRoles : cricketRoles;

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
      setNotice(`${displayName} was created and added to ${team?.name ?? 'the squad'}.`);
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The player could not be created.');
    } finally {
      setBusy(false);
    }
  }

  async function addExistingPlayer(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(event.currentTarget);
    const playerId = formString(form, 'playerId');
    if (!playerId) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await addRosterPlayer(playerId, formString(form, 'jerseyNumber'), formString(form, 'role'));
      formElement.reset();
      setNotice('Player added to the squad.');
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The player could not be added.');
    } finally {
      setBusy(false);
    }
  }

  async function removePlayer(entry: RosterEntry) {
    if (
      !user?.activeOrganizationId ||
      !window.confirm(`Remove ${entry.player.displayName} from this squad?`)
    )
      return;
    setBusy(true);
    setError('');
    try {
      await apiRequest(
        apiUrl,
        `/organizations/${user.activeOrganizationId}/tournaments/${tournamentId}/roster/${entry.id}`,
        { method: 'DELETE', body: '{}' },
      );
      setNotice('Player removed from the squad.');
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
              required
              autoFocus
            />
            <div className="compact-field-row">
              <Input name="jerseyNumber" label="Jersey no." type="number" min={0} max={999} />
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
            <Button type="submit" loading={busy}>
              Create and add to squad
            </Button>
          </form>
          {availablePlayers.length ? (
            <details className="existing-player-disclosure">
              <summary>Add an existing player instead</summary>
              <form className="ps-form-stack" onSubmit={(event) => void addExistingPlayer(event)}>
                <Select
                  name="playerId"
                  label="Player"
                  options={[
                    { value: '', label: 'Choose a player' },
                    ...availablePlayers.map(({ id, displayName }) => ({
                      value: id,
                      label: displayName,
                    })),
                  ]}
                />
                <div className="compact-field-row">
                  <Input name="jerseyNumber" label="Jersey no." type="number" min={0} max={999} />
                  <Select
                    name="role"
                    label="Role"
                    options={[{ value: '', label: 'No role' }, ...roleOptions]}
                  />
                </div>
                <Button type="submit" variant="outline" loading={busy}>
                  Add existing player
                </Button>
              </form>
            </details>
          ) : null}
        </Card>

        <div className="squad-directory">
          <div className="setup-directory__heading">
            <div>
              <span>{roster.length} squad members</span>
              <h2>Player squad</h2>
              <p>Review the people available for this team in {tournament.name}.</p>
            </div>
          </div>
          {roster.length ? (
            <div className="squad-list">
              {roster.map((entry) => {
                const role =
                  entry.roleLabel ||
                  entry.player.footballPosition ||
                  entry.player.playingRoles[0] ||
                  'Role not set';
                return (
                  <article className="squad-player-row" key={entry.id}>
                    <span className="resource-avatar resource-avatar--player" aria-hidden="true">
                      {initials(entry.player.displayName)}
                    </span>
                    <div className="squad-player-row__identity">
                      <strong>{entry.player.displayName}</strong>
                      <span>{entry.player.nationality || 'Nationality not set'}</span>
                    </div>
                    <div className="squad-player-row__role">
                      <span>Role</span>
                      <strong>{role.replaceAll('_', ' ')}</strong>
                    </div>
                    <div className="squad-player-row__number">
                      <span>Jersey</span>
                      <strong>{entry.jerseyNumber ?? entry.shirtNumber ?? '—'}</strong>
                    </div>
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={busy}
                      onClick={() => void removePlayer(entry)}
                    >
                      Remove
                    </Button>
                  </article>
                );
              })}
            </div>
          ) : (
            <EmptyState
              title={`No players in ${team.name}`}
              description="Use the form to create the first player. The player will be added to this squad automatically."
            />
          )}
        </div>
      </div>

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
            <span>Keep building</span>
            <strong>Add another team or prepare match resources.</strong>
          </div>
          <div className="component-row">
            <Link
              className="ps-button ps-button--outline ps-button--md"
              href={`/dashboard/tournaments/${tournamentId}/teams`}
            >
              Add another team
            </Link>
            <Link
              className="ps-button ps-button--primary ps-button--md"
              href={`/dashboard/tournaments/${tournamentId}/resources`}
            >
              Prepare resources
            </Link>
          </div>
        </div>
      ) : null}
    </OrganizerDashboardShell>
  );
}
