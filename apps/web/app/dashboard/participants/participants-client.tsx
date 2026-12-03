'use client';

import {
  AlertDialog,
  Badge,
  Button,
  Card,
  EmptyState,
  Input,
  Modal,
  OrganizerDashboardShell,
  Select,
  Skeleton,
  Tabs,
  Textarea,
} from '@playsync/ui';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { apiRequest } from '../../lib/api-client';

type User = { activeOrganizationId: string | null };
type Team = {
  id: string;
  name: string;
  shortName: string | null;
  slug: string;
  status: string;
  _count?: { rosters: number; registrations: number };
};
type Player = {
  id: string;
  displayName: string;
  nameBn: string | null;
  nationality: string | null;
  playingRoles: string[];
};
type Tournament = { id: string; name: string };
type Venue = { id: string; name: string; slug: string; city: string | null };
type Official = { id: string; displayName: string; type: string; email: string | null };
type RosterEntry = {
  id: string;
  jerseyNumber: number | null;
  team: { id: string; name: string };
  player: { id: string; displayName: string };
};
type Registration = {
  id: string;
  status: string;
  team: { id: string; name: string; shortName: string | null };
};

function formString(data: FormData, key: string): string {
  const value = data.get(key);
  return typeof value === 'string' ? value : '';
}

export function ParticipantsClient({ apiUrl }: { apiUrl: string }) {
  const router = useRouter();
  const [user, setUser] = useState<User>();
  const [teams, setTeams] = useState<Team[]>([]);
  const [players, setPlayers] = useState<Player[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [editRecord, setEditRecord] = useState<{
    kind: 'team' | 'player';
    id: string;
    label: string;
  }>();
  const [editName, setEditName] = useState('');
  const [deleteRecord, setDeleteRecord] = useState<{
    kind: 'team' | 'player';
    id: string;
    label: string;
  }>();

  const load = useCallback(async () => {
    try {
      const me = await apiRequest<User>(apiUrl, '/auth/me');
      setUser(me);
      if (!me.activeOrganizationId) return;
      const [teamPage, playerPage] = await Promise.all([
        apiRequest<{ items: Team[] }>(
          apiUrl,
          `/organizations/${me.activeOrganizationId}/teams?pageSize=50`,
        ),
        apiRequest<{ items: Player[] }>(
          apiUrl,
          `/organizations/${me.activeOrganizationId}/players?pageSize=50`,
        ),
      ]);
      setTeams(teamPage.items);
      setPlayers(playerPage.items);
    } catch {
      router.replace('/auth/login');
    }
  }, [apiUrl, router]);

  useEffect(() => {
    void load();
  }, [load]);

  async function create(event: FormEvent<HTMLFormElement>, kind: 'team' | 'player') {
    event.preventDefault();
    const formElement = event.currentTarget;
    if (!user?.activeOrganizationId) return;
    setBusy(true);
    setError('');
    setNotice('');
    const data = new FormData(event.currentTarget);
    const body =
      kind === 'team'
        ? {
            name: data.get('name'),
            slug: data.get('slug'),
            shortName: data.get('shortName') || null,
          }
        : {
            displayName: data.get('displayName'),
            playingRoles: [],
            privacy: { showContact: false, showDateOfBirth: false },
          };
    try {
      await apiRequest(
        apiUrl,
        `/organizations/${user.activeOrganizationId}/${kind === 'team' ? 'teams' : 'players'}`,
        { method: 'POST', body: JSON.stringify(body) },
      );
      formElement.reset();
      setNotice(`${kind === 'team' ? 'Team' : 'Player'} created.`);
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not save participant.');
    } finally {
      setBusy(false);
    }
  }

  async function uploadAsset(kind: 'team' | 'player', id: string, file: File) {
    if (!user?.activeOrganizationId) return;
    setError('');
    setNotice('');
    const body = new FormData();
    body.append('file', file);
    try {
      await apiRequest(
        apiUrl,
        `/organizations/${user.activeOrganizationId}/${kind === 'team' ? `teams/${id}/logo` : `players/${id}/photo`}`,
        { method: 'POST', body },
      );
      setNotice(`${kind === 'team' ? 'Team logo' : 'Player photo'} uploaded.`);
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not upload the image.');
    }
  }

  async function mutate(path: string, init: RequestInit, success: string) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await apiRequest(apiUrl, path, init);
      setNotice(success);
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The action could not be completed.');
    } finally {
      setBusy(false);
    }
  }

  function beginEdit(kind: 'team' | 'player', id: string, label: string) {
    setEditRecord({ kind, id, label });
    setEditName(label);
  }

  async function saveEdit() {
    if (!editRecord || !user?.activeOrganizationId || !editName.trim()) return;
    const collection = editRecord.kind === 'team' ? 'teams' : 'players';
    const field = editRecord.kind === 'team' ? 'name' : 'displayName';
    await mutate(
      `/organizations/${user.activeOrganizationId}/${collection}/${editRecord.id}`,
      { method: 'PATCH', body: JSON.stringify({ [field]: editName.trim() }) },
      `${editRecord.kind === 'team' ? 'Team' : 'Player'} updated.`,
    );
    setEditRecord(undefined);
  }

  async function confirmDelete() {
    if (!deleteRecord || !user?.activeOrganizationId) return;
    const collection = deleteRecord.kind === 'team' ? 'teams' : 'players';
    await mutate(
      `/organizations/${user.activeOrganizationId}/${collection}/${deleteRecord.id}`,
      { method: 'DELETE', body: '{}' },
      `${deleteRecord.kind === 'team' ? 'Team' : 'Player'} deleted.`,
    );
    setDeleteRecord(undefined);
  }

  return (
    <OrganizerDashboardShell title="Shared resources">
      <section className="management-hero">
        <div>
          <Badge tone="brand">Organization directory</Badge>
          <h1>Reusable records for all your tournaments.</h1>
          <p>
            Maintain shared teams, players, venues and officials here. For the clearest setup flow,
            open a tournament and manage its teams and squads there.
          </p>
        </div>
        <div className="management-hero__actions">
          <a className="ps-button ps-button--primary ps-button--md" href="#people-management">
            Manage records
          </a>
          <Link
            className="ps-button ps-button--outline ps-button--md"
            href="/dashboard/tournaments"
          >
            Manage a tournament
          </Link>
        </div>
        <dl className="management-summary">
          <div>
            <dt>Teams</dt>
            <dd>{teams.length}</dd>
          </div>
          <div>
            <dt>Players</dt>
            <dd>{players.length}</dd>
          </div>
          <div>
            <dt>Roster places</dt>
            <dd>{teams.reduce((sum, team) => sum + (team._count?.rosters ?? 0), 0)}</dd>
          </div>
        </dl>
      </section>
      {error && <Card className="ps-alert ps-alert-error">{error}</Card>}
      {notice && <Card className="ps-alert ps-alert-success">{notice}</Card>}
      {!user ? (
        <Skeleton lines={5} />
      ) : !user.activeOrganizationId ? (
        <EmptyState
          title="Create an organization first"
          description="Participant records belong to an organization."
        />
      ) : (
        <section className="management-tabs" id="people-management">
          <Tabs
            items={[
              {
                value: 'teams',
                label: `Teams (${teams.length})`,
                content: (
                  <div className="resource-workspace">
                    <Card
                      title="Add a team"
                      description="Create a reusable team profile for registrations and fixtures."
                      className="resource-workspace__form"
                    >
                      <form
                        className="ps-form-stack"
                        onSubmit={(event) => void create(event, 'team')}
                      >
                        <Input name="name" label="Team name" required />
                        <Input name="shortName" label="Short name" />
                        <Input
                          name="slug"
                          label="Public slug"
                          required
                          pattern="[a-z0-9]+(?:-[a-z0-9]+)*"
                        />
                        <Button type="submit" loading={busy}>
                          Create team
                        </Button>
                      </form>
                    </Card>
                    <Card
                      title="Team directory"
                      description="Upload branding, update details, or remove unused teams."
                      className="resource-workspace__directory"
                    >
                      {teams.length ? (
                        <div className="ps-list">
                          {teams.map((team) => (
                            <div className="ps-list-row" key={team.id}>
                              <span className="resource-avatar" aria-hidden="true">
                                {(team.shortName || team.name).slice(0, 2).toUpperCase()}
                              </span>
                              <div>
                                <strong>{team.name}</strong>
                                <span>
                                  {team.shortName || team.slug} · {team._count?.rosters ?? 0} roster
                                  places
                                </span>
                              </div>
                              <label className="ps-file-compact">
                                Upload logo
                                <input
                                  type="file"
                                  accept="image/jpeg,image/png,image/webp"
                                  onChange={(event) => {
                                    const file = event.target.files?.[0];
                                    if (file) void uploadAsset('team', team.id, file);
                                  }}
                                />
                              </label>
                              <Badge tone={team.status === 'ACTIVE' ? 'success' : 'neutral'}>
                                {team.status}
                              </Badge>
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => beginEdit('team', team.id, team.name)}
                              >
                                Edit
                              </Button>
                              <Button
                                size="sm"
                                variant="danger"
                                onClick={() =>
                                  setDeleteRecord({ kind: 'team', id: team.id, label: team.name })
                                }
                              >
                                Delete
                              </Button>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <EmptyState
                          title="No teams yet"
                          description="Create a team to register it for a tournament."
                        />
                      )}
                    </Card>
                  </div>
                ),
              },
              {
                value: 'players',
                label: `Players (${players.length})`,
                content: (
                  <div className="resource-workspace">
                    <Card
                      title="Add a player"
                      description="Create one player profile and reuse it across tournament squads."
                      className="resource-workspace__form"
                    >
                      <form
                        className="ps-form-stack"
                        onSubmit={(event) => void create(event, 'player')}
                      >
                        <Input name="displayName" label="Display name" required />
                        <Button type="submit" loading={busy}>
                          Create player
                        </Button>
                      </form>
                    </Card>
                    <Card
                      title="Player directory"
                      description="Maintain player identity, profile photo, and role assignment."
                      className="resource-workspace__directory"
                    >
                      {players.length ? (
                        <div className="ps-list">
                          {players.map((player) => (
                            <div className="ps-list-row" key={player.id}>
                              <span
                                className="resource-avatar resource-avatar--player"
                                aria-hidden="true"
                              >
                                {player.displayName
                                  .split(/\s+/)
                                  .map((part) => part[0])
                                  .join('')
                                  .slice(0, 2)
                                  .toUpperCase()}
                              </span>
                              <div>
                                <strong>{player.displayName}</strong>
                                <span>{player.nationality || 'Profile needs details'}</span>
                              </div>
                              <label className="ps-file-compact">
                                Upload photo
                                <input
                                  type="file"
                                  accept="image/jpeg,image/png,image/webp"
                                  onChange={(event) => {
                                    const file = event.target.files?.[0];
                                    if (file) void uploadAsset('player', player.id, file);
                                  }}
                                />
                              </label>
                              <Badge tone="neutral">
                                {player.playingRoles.length
                                  ? player.playingRoles.join(', ')
                                  : 'Role unassigned'}
                              </Badge>
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => beginEdit('player', player.id, player.displayName)}
                              >
                                Edit
                              </Button>
                              <Button
                                size="sm"
                                variant="danger"
                                onClick={() =>
                                  setDeleteRecord({
                                    kind: 'player',
                                    id: player.id,
                                    label: player.displayName,
                                  })
                                }
                              >
                                Delete
                              </Button>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <EmptyState
                          title="No players yet"
                          description="Players can be reused across tournament rosters."
                        />
                      )}
                    </Card>
                  </div>
                ),
              },
              {
                value: 'operations',
                label: 'Venues, officials & squads',
                content: (
                  <ParticipantOperations
                    apiUrl={apiUrl}
                    organizationId={user.activeOrganizationId}
                    teams={teams}
                    players={players}
                  />
                ),
              },
            ]}
          />
        </section>
      )}
      <Modal
        open={Boolean(editRecord)}
        onOpenChange={(open) => {
          if (!open) setEditRecord(undefined);
        }}
        title={`Edit ${editRecord?.kind ?? 'record'}`}
        description="Update the display name used throughout tournament management."
        footer={
          <>
            <Button variant="ghost" onClick={() => setEditRecord(undefined)}>
              Cancel
            </Button>
            <Button loading={busy} disabled={!editName.trim()} onClick={() => void saveEdit()}>
              Save changes
            </Button>
          </>
        }
      >
        <Input
          label={editRecord?.kind === 'team' ? 'Team name' : 'Player display name'}
          value={editName}
          onChange={(event) => setEditName(event.target.value)}
          autoFocus
        />
      </Modal>
      <AlertDialog
        open={Boolean(deleteRecord)}
        onOpenChange={(open) => {
          if (!open) setDeleteRecord(undefined);
        }}
        title={`Delete ${deleteRecord?.label ?? 'record'}?`}
        description="This removes the record from active management. Historical tournament references remain protected."
        footer={
          <>
            <Button variant="ghost" onClick={() => setDeleteRecord(undefined)}>
              Cancel
            </Button>
            <Button variant="danger" loading={busy} onClick={() => void confirmDelete()}>
              Delete record
            </Button>
          </>
        }
      >
        <p>Review the name carefully before confirming this action.</p>
      </AlertDialog>
    </OrganizerDashboardShell>
  );
}

function ParticipantOperations({
  apiUrl,
  organizationId,
  teams,
  players,
}: {
  apiUrl: string;
  organizationId: string;
  teams: Team[];
  players: Player[];
}) {
  const [tournaments, setTournaments] = useState<Tournament[]>([]);
  const [venues, setVenues] = useState<Venue[]>([]);
  const [officials, setOfficials] = useState<Official[]>([]);
  const [tournamentId, setTournamentId] = useState('');
  const [roster, setRoster] = useState<RosterEntry[]>([]);
  const [registrations, setRegistrations] = useState<Registration[]>([]);
  const [csvKind, setCsvKind] = useState<'teams' | 'players'>('teams');
  const [csv, setCsv] = useState('');
  const [csvResult, setCsvResult] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const loadResources = useCallback(async () => {
    try {
      const [tournamentData, venueData, officialData] = await Promise.all([
        apiRequest<Tournament[]>(apiUrl, `/organizations/${organizationId}/tournaments`),
        apiRequest<{ items: Venue[] }>(
          apiUrl,
          `/organizations/${organizationId}/venues?pageSize=100`,
        ),
        apiRequest<{ items: Official[] }>(
          apiUrl,
          `/organizations/${organizationId}/officials?pageSize=100`,
        ),
      ]);
      setTournaments(tournamentData);
      setVenues(venueData.items);
      setOfficials(officialData.items);
      setTournamentId((current) => current || tournamentData[0]?.id || '');
    } catch (caught) {
      setError(
        caught instanceof Error ? caught.message : 'Participant resources could not be loaded.',
      );
    }
  }, [apiUrl, organizationId]);

  const loadTournamentPeople = useCallback(async () => {
    if (!tournamentId) {
      setRoster([]);
      setRegistrations([]);
      return;
    }
    try {
      const [rosterData, registrationData] = await Promise.all([
        apiRequest<{ items: RosterEntry[] }>(
          apiUrl,
          `/organizations/${organizationId}/tournaments/${tournamentId}/roster?pageSize=100`,
        ),
        apiRequest<Registration[]>(
          apiUrl,
          `/organizations/${organizationId}/tournaments/${tournamentId}/registrations`,
        ),
      ]);
      setRoster(rosterData.items);
      setRegistrations(registrationData);
    } catch (caught) {
      setError(
        caught instanceof Error ? caught.message : 'Tournament participants could not be loaded.',
      );
    }
  }, [apiUrl, organizationId, tournamentId]);

  useEffect(() => void loadResources(), [loadResources]);
  useEffect(() => void loadTournamentPeople(), [loadTournamentPeople]);

  async function action(work: () => Promise<unknown>, success: string, reload = true) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await work();
      setNotice(success);
      if (reload) {
        await Promise.all([loadResources(), loadTournamentPeople()]);
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The action could not be completed.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      {error ? <p className="form-notice form-notice--error">{error}</p> : null}
      {notice ? <p className="form-notice form-notice--success">{notice}</p> : null}
      <nav className="resource-subnav" aria-label="Participant operations sections">
        <a href="#venues-officials">Venues &amp; officials</a>
        <a href="#registrations-rosters">Registrations &amp; rosters</a>
        <a href="#csv-tools">CSV tools</a>
      </nav>
      <section id="venues-officials" className="resource-section">
        <div className="resource-section__heading">
          <div>
            <span>01</span>
            <h2>Match-day resources</h2>
          </div>
          <p>Keep grounds and match officials ready before fixtures are scheduled.</p>
        </div>
        <div className="ps-dashboard-grid">
          <Card title="Venues" description="Reusable grounds and fields for tournament fixtures.">
            <form
              className="ps-form-stack"
              onSubmit={(event) => {
                event.preventDefault();
                const data = new FormData(event.currentTarget);
                void action(
                  () =>
                    apiRequest(apiUrl, `/organizations/${organizationId}/venues`, {
                      method: 'POST',
                      body: JSON.stringify({
                        name: data.get('name'),
                        slug: data.get('slug'),
                        city: data.get('city') || null,
                        countryCode: 'BD',
                        timezone: 'Asia/Dhaka',
                      }),
                    }),
                  'Venue created.',
                );
              }}
            >
              <Input name="name" label="Venue name" required />
              <Input name="slug" label="Venue slug" pattern="[a-z0-9]+(?:-[a-z0-9]+)*" required />
              <Input name="city" label="City" />
              <Button type="submit" loading={busy}>
                Create venue
              </Button>
            </form>
            <div className="ps-list">
              {venues.map((venue) => (
                <div className="ps-list-row" key={venue.id}>
                  <div>
                    <strong>{venue.name}</strong>
                    <span>{venue.city || venue.slug}</span>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      const name = window.prompt('Venue name', venue.name);
                      if (!name || name === venue.name) return;
                      void action(
                        () =>
                          apiRequest(
                            apiUrl,
                            `/organizations/${organizationId}/venues/${venue.id}`,
                            {
                              method: 'PATCH',
                              body: JSON.stringify({ name }),
                            },
                          ),
                        'Venue updated.',
                      );
                    }}
                  >
                    Edit
                  </Button>
                </div>
              ))}
            </div>
          </Card>

          <Card
            title="Officials"
            description="Umpires, referees, scorers, and broadcast operators."
          >
            <form
              className="ps-form-stack"
              onSubmit={(event) => {
                event.preventDefault();
                const data = new FormData(event.currentTarget);
                void action(
                  () =>
                    apiRequest(apiUrl, `/organizations/${organizationId}/officials`, {
                      method: 'POST',
                      body: JSON.stringify({
                        displayName: data.get('displayName'),
                        type: data.get('type'),
                        email: data.get('email') || null,
                      }),
                    }),
                  'Official created.',
                );
              }}
            >
              <Input name="displayName" label="Official name" required />
              <Select
                name="type"
                label="Official type"
                options={[
                  { value: 'UMPIRE', label: 'Umpire' },
                  { value: 'REFEREE', label: 'Referee' },
                  { value: 'ASSISTANT_REFEREE', label: 'Assistant referee' },
                  { value: 'SCORER', label: 'Scorer' },
                  { value: 'STREAM_OPERATOR', label: 'Stream operator' },
                  { value: 'OTHER', label: 'Other' },
                ]}
              />
              <Input name="email" label="Email" type="email" />
              <Button type="submit" loading={busy}>
                Create official
              </Button>
            </form>
            <div className="ps-list">
              {officials.map((official) => (
                <div className="ps-list-row" key={official.id}>
                  <div>
                    <strong>{official.displayName}</strong>
                    <span>{official.type.replaceAll('_', ' ')}</span>
                  </div>
                  <Button
                    size="sm"
                    variant="danger"
                    onClick={() => {
                      if (!window.confirm(`Delete ${official.displayName}?`)) return;
                      void action(
                        () =>
                          apiRequest(
                            apiUrl,
                            `/organizations/${organizationId}/officials/${official.id}`,
                            { method: 'DELETE', body: '{}' },
                          ),
                        'Official deleted.',
                      );
                    }}
                  >
                    Delete
                  </Button>
                </div>
              ))}
            </div>
          </Card>
        </div>
      </section>

      <section id="registrations-rosters" className="resource-section">
        <div className="resource-section__heading">
          <div>
            <span>02</span>
            <h2>Tournament squads</h2>
          </div>
          <p>Approve teams and assemble a clean player roster for the selected tournament.</p>
        </div>
        <Card
          title="Registrations and rosters"
          description="Register teams and assign reusable players to a tournament squad."
        >
          <Select
            label="Tournament"
            value={tournamentId}
            options={
              tournaments.length
                ? tournaments.map(({ id, name }) => ({ value: id, label: name }))
                : [{ value: '', label: 'No tournaments' }]
            }
            onChange={(event) => setTournamentId(event.target.value)}
          />
          {tournamentId ? (
            <div className="ps-dashboard-grid">
              <form
                className="ps-form-stack"
                onSubmit={(event) => {
                  event.preventDefault();
                  const data = new FormData(event.currentTarget);
                  const teamId = formString(data, 'teamId');
                  if (!teamId) return;
                  void action(
                    () =>
                      apiRequest(
                        apiUrl,
                        `/organizations/${organizationId}/tournaments/${tournamentId}/registrations/${teamId}`,
                        { method: 'POST', body: '{}' },
                      ),
                    'Team registered.',
                  );
                }}
              >
                <Select
                  name="teamId"
                  label="Team to register"
                  options={[
                    { value: '', label: 'Choose a team' },
                    ...teams.map(({ id, name }) => ({ value: id, label: name })),
                  ]}
                />
                <Button type="submit" loading={busy}>
                  Register team
                </Button>
                <div className="ps-list">
                  {registrations.map((registration) => (
                    <div className="ps-list-row" key={registration.id}>
                      <div>
                        <strong>{registration.team.name}</strong>
                        <span>{registration.status}</span>
                      </div>
                      <Select
                        aria-label={`Registration status for ${registration.team.name}`}
                        value={registration.status}
                        options={['PENDING', 'APPROVED', 'REJECTED', 'WITHDRAWN'].map((value) => ({
                          value,
                          label: value,
                        }))}
                        onChange={(event) =>
                          void action(
                            () =>
                              apiRequest(
                                apiUrl,
                                `/organizations/${organizationId}/registrations/${registration.id}`,
                                {
                                  method: 'PATCH',
                                  body: JSON.stringify({ status: event.target.value }),
                                },
                              ),
                            'Registration updated.',
                          )
                        }
                      />
                    </div>
                  ))}
                </div>
              </form>
              <form
                className="ps-form-stack"
                onSubmit={(event) => {
                  event.preventDefault();
                  const data = new FormData(event.currentTarget);
                  const teamId = formString(data, 'teamId');
                  const playerId = formString(data, 'playerId');
                  if (!teamId || !playerId) return;
                  const rawJersey = formString(data, 'jerseyNumber');
                  void action(
                    () =>
                      apiRequest(
                        apiUrl,
                        `/organizations/${organizationId}/tournaments/${tournamentId}/roster`,
                        {
                          method: 'POST',
                          body: JSON.stringify({
                            teamId,
                            playerId,
                            jerseyNumber: rawJersey ? Number(rawJersey) : null,
                          }),
                        },
                      ),
                    'Roster entry saved.',
                  );
                }}
              >
                <Select
                  name="teamId"
                  label="Roster team"
                  options={[
                    { value: '', label: 'Choose a team' },
                    ...teams.map(({ id, name }) => ({ value: id, label: name })),
                  ]}
                />
                <Select
                  name="playerId"
                  label="Player"
                  options={[
                    { value: '', label: 'Choose a player' },
                    ...players.map(({ id, displayName }) => ({ value: id, label: displayName })),
                  ]}
                />
                <Input name="jerseyNumber" label="Jersey number" type="number" min={0} max={999} />
                <Button type="submit" loading={busy}>
                  Add to roster
                </Button>
                <div className="ps-list">
                  {roster.map((entry) => (
                    <div className="ps-list-row" key={entry.id}>
                      <div>
                        <strong>{entry.player.displayName}</strong>
                        <span>
                          {entry.team.name}
                          {entry.jerseyNumber === null ? '' : ` · #${entry.jerseyNumber}`}
                        </span>
                      </div>
                      <Button
                        size="sm"
                        variant="danger"
                        onClick={() =>
                          void action(
                            () =>
                              apiRequest(
                                apiUrl,
                                `/organizations/${organizationId}/tournaments/${tournamentId}/roster/${entry.id}`,
                                { method: 'DELETE', body: '{}' },
                              ),
                            'Player removed from roster.',
                          )
                        }
                      >
                        Remove
                      </Button>
                    </div>
                  ))}
                </div>
              </form>
            </div>
          ) : (
            <EmptyState
              title="No tournament selected"
              description="Create a tournament before managing registrations and rosters."
            />
          )}
        </Card>
      </section>

      <section id="csv-tools" className="resource-section">
        <div className="resource-section__heading">
          <div>
            <span>03</span>
            <h2>Bulk data tools</h2>
          </div>
          <p>Move larger team and player lists safely with a validation preview.</p>
        </div>
        <Card
          title="CSV import and export"
          description="Preview validation before importing teams or players."
        >
          <div className="ps-form-stack">
            <Select
              label="Record type"
              value={csvKind}
              options={[
                { value: 'teams', label: 'Teams' },
                { value: 'players', label: 'Players' },
              ]}
              onChange={(event) => setCsvKind(event.target.value as 'teams' | 'players')}
            />
            <Textarea
              label="CSV content"
              rows={7}
              value={csv}
              onChange={(event) => setCsv(event.target.value)}
              hint={
                csvKind === 'teams' ? 'Required columns: name,slug' : 'Required column: displayName'
              }
            />
            <div className="component-row">
              <Button
                variant="outline"
                disabled={!csv.trim() || busy}
                onClick={() =>
                  void action(
                    async () => {
                      const result = await apiRequest<{
                        totalRows: number;
                        validRows: number;
                        errors: unknown[];
                      }>(apiUrl, `/organizations/${organizationId}/${csvKind}/import/preview`, {
                        method: 'POST',
                        body: JSON.stringify({ csv }),
                      });
                      setCsvResult(
                        `${result.validRows} of ${result.totalRows} rows are valid${result.errors.length ? `; ${result.errors.length} error(s)` : ''}.`,
                      );
                    },
                    'CSV preview completed.',
                    false,
                  )
                }
              >
                Preview import
              </Button>
              <Button
                disabled={!csv.trim() || busy}
                onClick={() =>
                  void action(async () => {
                    const result = await apiRequest<{ imported: number; errors: unknown[] }>(
                      apiUrl,
                      `/organizations/${organizationId}/${csvKind}/import`,
                      { method: 'POST', body: JSON.stringify({ csv }) },
                    );
                    setCsvResult(
                      `${result.imported} row(s) imported${result.errors.length ? `; ${result.errors.length} failed` : ''}.`,
                    );
                  }, 'CSV import completed.')
                }
              >
                Import valid CSV
              </Button>
              <a
                className="ps-button ps-button--outline ps-button--md"
                href={`${apiUrl}/organizations/${organizationId}/${csvKind}/export`}
              >
                Download {csvKind} CSV
              </a>
            </div>
            {csvResult ? <p role="status">{csvResult}</p> : null}
          </div>
        </Card>
      </section>
    </>
  );
}
