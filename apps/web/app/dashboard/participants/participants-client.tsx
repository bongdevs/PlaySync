'use client';

import {
  Badge,
  Button,
  Card,
  EmptyState,
  Input,
  OrganizerDashboardShell,
  Skeleton,
} from '@playsync/ui';
import { useRouter } from 'next/navigation';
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

export function ParticipantsClient({ apiUrl }: { apiUrl: string }) {
  const router = useRouter();
  const [user, setUser] = useState<User>();
  const [teams, setTeams] = useState<Team[]>([]);
  const [players, setPlayers] = useState<Player[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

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
            nameBn: data.get('nameBn') || null,
            playingRoles: [],
            privacy: { showContact: false, showDateOfBirth: false },
          };
    try {
      await apiRequest(
        apiUrl,
        `/organizations/${user.activeOrganizationId}/${kind === 'team' ? 'teams' : 'players'}`,
        { method: 'POST', body: JSON.stringify(body) },
      );
      event.currentTarget.reset();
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

  return (
    <OrganizerDashboardShell title="Teams, players & officials">
      <div className="ps-dashboard-content">
        <div className="ps-page-heading">
          <div>
            <Badge tone="neutral">Participant management</Badge>
            <h1>Teams, players, rosters and officials</h1>
            <p>Reusable organization records with tournament-specific rosters and approvals.</p>
          </div>
        </div>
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
          <>
            <div className="ps-dashboard-grid">
              <Card>
                <h2>Create team</h2>
                <form className="ps-form-stack" onSubmit={(event) => void create(event, 'team')}>
                  <Input name="name" label="Team name" required />
                  <Input name="shortName" label="Short name" />
                  <Input name="slug" label="Slug" required pattern="[a-z0-9]+(?:-[a-z0-9]+)*" />
                  <Button type="submit" disabled={busy}>
                    Create team
                  </Button>
                </form>
              </Card>
              <Card>
                <h2>Create player</h2>
                <form className="ps-form-stack" onSubmit={(event) => void create(event, 'player')}>
                  <Input name="displayName" label="Display name" required />
                  <Input name="nameBn" label="Bangla name" />
                  <Button type="submit" disabled={busy}>
                    Create player
                  </Button>
                </form>
              </Card>
            </div>
            <div className="ps-dashboard-grid">
              <Card>
                <h2>Teams ({teams.length})</h2>
                {teams.length ? (
                  <div className="ps-list">
                    {teams.map((team) => (
                      <div className="ps-list-row" key={team.id}>
                        <div>
                          <strong>{team.name}</strong>
                          <span>{team.shortName || team.slug}</span>
                        </div>
                        <label className="ps-file-compact">
                          Logo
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
              <Card>
                <h2>Players ({players.length})</h2>
                {players.length ? (
                  <div className="ps-list">
                    {players.map((player) => (
                      <div className="ps-list-row" key={player.id}>
                        <div>
                          <strong>{player.displayName}</strong>
                          <span>{player.nameBn || player.nationality || 'Profile incomplete'}</span>
                        </div>
                        <label className="ps-file-compact">
                          Photo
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
                          {Array.isArray(player.playingRoles) && player.playingRoles.length
                            ? player.playingRoles.join(', ')
                            : 'Unassigned'}
                        </Badge>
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
          </>
        )}
      </div>
    </OrganizerDashboardShell>
  );
}
