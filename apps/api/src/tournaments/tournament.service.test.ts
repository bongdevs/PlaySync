import { describe, expect, it, vi } from 'vitest';

import { TournamentService } from './tournament.service.js';

process.env.AUTH_TOKEN_SECRET = 'tournament-delete-test-secret-at-least-32-characters';

describe('TournamentService deletion', () => {
  it('soft-deletes the tournament and disables active competition access', async () => {
    const tournament = {
      id: 'tournament-id',
      organizationId: 'organization-id',
      name: 'Community Cup',
      status: 'ACTIVE',
      visibility: 'PUBLIC',
    };
    const transaction = {
      tournamentAssignment: { updateMany: vi.fn().mockResolvedValue({ count: 1 }) },
      tournamentTeamRegistration: { updateMany: vi.fn().mockResolvedValue({ count: 2 }) },
      teamRoster: { updateMany: vi.fn().mockResolvedValue({ count: 20 }) },
      match: { updateMany: vi.fn().mockResolvedValue({ count: 4 }) },
      overlayAccess: { updateMany: vi.fn().mockResolvedValue({ count: 1 }) },
      tournament: { update: vi.fn().mockResolvedValue({}) },
      auditLog: { create: vi.fn().mockResolvedValue({}) },
    };
    const database = {
      tournament: { findFirst: vi.fn().mockResolvedValue(tournament) },
      overlayAccess: { findMany: vi.fn().mockResolvedValue([{ id: 'overlay-id' }]) },
      $transaction: vi.fn(async (work: (client: typeof transaction) => Promise<void>) =>
        work(transaction),
      ),
    };
    const overlayConnections = { revoke: vi.fn() };
    const service = new TournamentService(
      database as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      overlayConnections as never,
    );

    await expect(
      service.delete('user-id', tournament.organizationId, tournament.id),
    ).resolves.toEqual({ deleted: true });
    expect(transaction.tournament.update).toHaveBeenCalledWith({
      where: { id: tournament.id },
      data: { deletedAt: expect.any(Date), visibility: 'PRIVATE' },
    });
    expect(transaction.match.updateMany).toHaveBeenCalledWith({
      where: {
        organizationId: tournament.organizationId,
        tournamentId: tournament.id,
        deletedAt: null,
      },
      data: { deletedAt: expect.any(Date) },
    });
    expect(transaction.overlayAccess.updateMany).toHaveBeenCalledWith({
      where: {
        organizationId: tournament.organizationId,
        tournamentId: tournament.id,
        enabled: true,
      },
      data: { enabled: false, revokedAt: expect.any(Date) },
    });
    expect(transaction.auditLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ action: 'tournament.deleted', entityId: tournament.id }),
    });
    expect(overlayConnections.revoke).toHaveBeenCalledWith('overlay-id');
  });
});
