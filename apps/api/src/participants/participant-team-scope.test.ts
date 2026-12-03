import { describe, expect, it, vi } from 'vitest';
import { ParticipantService } from './participant.service.js';

process.env.AUTH_TOKEN_SECRET = 'participant-team-scope-test-secret-32-characters';

const membership = (codes: string[]) => ({
  id: 'member-a',
  roles: [{ role: { permissions: codes.map((code) => ({ permission: { code } })) } }],
});

function build({ codes, assigned = 0 }: { codes: string[]; assigned?: number }) {
  const database = {
    team: {
      findFirst: vi.fn().mockResolvedValue({ id: 'team-a' }),
      update: vi.fn().mockResolvedValue({ id: 'team-a' }),
    },
    tournament: { findFirst: vi.fn().mockResolvedValue({ id: 'tournament-a' }) },
    tournamentAssignment: { count: vi.fn().mockResolvedValue(assigned) },
    tournamentSetting: { findUnique: vi.fn().mockResolvedValue(null) },
    teamRoster: {
      findFirst: vi.fn().mockResolvedValue({ teamId: 'team-b' }),
      updateMany: vi.fn().mockResolvedValue({ count: 1 }),
    },
    auditLog: { create: vi.fn() },
  };
  const organizations = { assertPermissions: vi.fn().mockResolvedValue(membership(codes)) };
  const service = new ParticipantService(
    database as never,
    organizations as never,
    {} as never,
    {} as never,
    {} as never,
  );
  return { service, database };
}

describe('ParticipantService team-manager scope', () => {
  it('lets organizers edit any team field', async () => {
    const { service, database } = build({ codes: ['participants.manage'] });
    await service.updateTeam('user-a', 'organization-a', 'team-a', { status: 'INACTIVE' });
    expect(database.team.update).toHaveBeenCalled();
    expect(database.tournamentAssignment.count).not.toHaveBeenCalled();
  });

  it('lets an assigned team manager edit contact and colour fields', async () => {
    const { service, database } = build({ codes: ['rosters.manage_assigned'], assigned: 1 });
    await service.updateTeam('user-a', 'organization-a', 'team-a', { primaryColor: '#112233' });
    expect(database.tournamentAssignment.count).toHaveBeenCalledWith({
      where: expect.objectContaining({
        organizationMemberId: 'member-a',
        type: 'TEAM_MANAGER',
        teamId: 'team-a',
      }),
    });
    expect(database.team.update).toHaveBeenCalled();
  });

  it('blocks team managers from organizer-only team fields', async () => {
    const { service, database } = build({ codes: ['rosters.manage_assigned'], assigned: 1 });
    await expect(
      service.updateTeam('user-a', 'organization-a', 'team-a', {
        name: 'Renamed',
        status: 'ACTIVE',
      }),
    ).rejects.toMatchObject({ response: { code: 'TEAM_FIELD_RESTRICTED' } });
    expect(database.team.update).not.toHaveBeenCalled();
  });

  it('blocks team managers from teams they are not assigned to', async () => {
    const { service, database } = build({ codes: ['rosters.manage_assigned'], assigned: 0 });
    await expect(
      service.updateTeam('user-a', 'organization-a', 'team-a', { primaryColor: '#112233' }),
    ).rejects.toMatchObject({ response: { code: 'PERMISSION_DENIED' } });
    expect(database.team.update).not.toHaveBeenCalled();
  });

  it("checks the roster entry's own team before removing it", async () => {
    const { service, database } = build({ codes: ['rosters.manage_assigned'], assigned: 0 });
    await expect(
      service.removeRoster('user-a', 'organization-a', 'tournament-a', 'roster-1'),
    ).rejects.toMatchObject({ response: { code: 'PERMISSION_DENIED' } });
    expect(database.tournamentAssignment.count).toHaveBeenCalledWith({
      where: expect.objectContaining({ teamId: 'team-b', tournamentId: 'tournament-a' }),
    });
    expect(database.teamRoster.updateMany).not.toHaveBeenCalled();
  });

  it('denies members with neither permission', async () => {
    const { service } = build({ codes: ['participants.read'] });
    await expect(
      service.updateTeam('user-a', 'organization-a', 'team-a', { primaryColor: '#112233' }),
    ).rejects.toMatchObject({ response: { code: 'PERMISSION_DENIED' } });
  });
});
