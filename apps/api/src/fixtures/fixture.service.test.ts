import { describe, expect, it, vi } from 'vitest';

import { FixtureService } from './fixture.service.js';

describe('FixtureService', () => {
  function liveMatchService() {
    const liveMatch = { id: 'live-match', status: 'LIVE', participants: [] };
    const transaction = { match: { update: vi.fn().mockResolvedValue(liveMatch) } };
    const database = {
      match: { findFirst: vi.fn().mockResolvedValue(liveMatch) },
      auditLog: { create: vi.fn().mockResolvedValue({}) },
      $transaction: vi.fn(async (callback: (client: typeof transaction) => Promise<unknown>) =>
        callback(transaction),
      ),
    };
    const organizations = { assertPermissions: vi.fn().mockResolvedValue({}) };
    return {
      service: new FixtureService(database as never, organizations as never),
      transaction,
    };
  }

  it('lets the organizer publish a match after scoring has started', async () => {
    const { service, transaction } = liveMatchService();

    await service.update('user', 'organization', 'tournament', 'live-match', {
      visibility: 'PUBLIC',
    });

    expect(transaction.match.update).toHaveBeenCalledWith({
      where: { id: 'live-match' },
      data: expect.objectContaining({ visibility: 'PUBLIC' }),
    });
  });

  it('keeps the schedule of a started match locked', async () => {
    const { service, transaction } = liveMatchService();

    await expect(
      service.update('user', 'organization', 'tournament', 'live-match', {
        visibility: 'PUBLIC',
        scheduledAt: new Date('2026-12-10T04:00:00Z'),
      }),
    ).rejects.toMatchObject({ response: { code: 'MATCH_LOCKED' } });
    expect(transaction.match.update).not.toHaveBeenCalled();
  });

  it('soft-deletes a completed match and its active fixture relations', async () => {
    const completedMatch = {
      id: 'match-id',
      code: 'FINAL-01',
      status: 'COMPLETED',
      participants: [],
    };
    const transaction = {
      matchAssignment: { updateMany: vi.fn().mockResolvedValue({ count: 1 }) },
      matchParticipant: { updateMany: vi.fn().mockResolvedValue({ count: 2 }) },
      matchDependency: { deleteMany: vi.fn().mockResolvedValue({ count: 0 }) },
      match: { update: vi.fn().mockResolvedValue({}) },
    };
    const database = {
      match: { findFirst: vi.fn().mockResolvedValue(completedMatch) },
      auditLog: { create: vi.fn().mockResolvedValue({}) },
      $transaction: vi.fn(async (callback: (client: typeof transaction) => Promise<void>) =>
        callback(transaction),
      ),
    };
    const organizations = { assertPermissions: vi.fn().mockResolvedValue({}) };
    const service = new FixtureService(database as never, organizations as never);

    await expect(
      service.delete('user', 'organization', 'tournament', completedMatch.id),
    ).resolves.toEqual({ deleted: true });
    expect(transaction.match.update).toHaveBeenCalledWith({
      where: { id: completedMatch.id },
      data: expect.objectContaining({
        code: `FINAL-01~deleted~${completedMatch.id}`,
        deletedAt: expect.any(Date),
      }),
    });
    expect(database.auditLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ action: 'match.deleted', entityId: completedMatch.id }),
    });
  });

  it('releases a code held by a soft-deleted match before generating fixtures', async () => {
    const generated = {
      id: 'generated-match',
      code: 'M001',
      roundLabel: 'Match 1',
      scheduledAt: null,
      venueId: null,
      participants: [
        { side: 'HOME', teamId: '11111111-1111-4111-8111-111111111111' },
        { side: 'AWAY', teamId: '22222222-2222-4222-8222-222222222222' },
      ],
    };
    const transaction = {
      match: {
        findMany: vi.fn().mockResolvedValue([{ id: 'deleted-match', code: 'M001' }]),
        update: vi.fn().mockResolvedValue({}),
        create: vi.fn().mockResolvedValue(generated),
      },
      matchDependency: { create: vi.fn() },
      tournamentSetting: { upsert: vi.fn().mockResolvedValue({}) },
    };
    const database = {
      tournament: {
        findFirst: vi.fn().mockResolvedValue({
          id: 'tournament',
          sportId: 'football',
          status: 'DRAFT',
          visibility: 'PRIVATE',
          slug: 'cup',
          name: 'Cup',
        }),
      },
      team: {
        findMany: vi.fn().mockResolvedValue([
          { id: '11111111-1111-4111-8111-111111111111', name: 'Home' },
          { id: '22222222-2222-4222-8222-222222222222', name: 'Away' },
        ]),
      },
      match: {
        findMany: vi.fn().mockResolvedValueOnce([]).mockResolvedValueOnce([generated]),
      },
      $transaction: vi.fn(async (callback: (client: typeof transaction) => Promise<void>) =>
        callback(transaction),
      ),
    };
    const organizations = { assertPermissions: vi.fn().mockResolvedValue({}) };
    const service = new FixtureService(database as never, organizations as never);

    const result = await service.generate('user', 'organization', 'tournament', {
      format: 'SINGLE_MATCH',
      teamIds: ['11111111-1111-4111-8111-111111111111', '22222222-2222-4222-8222-222222222222'],
      startAt: null,
      intervalMinutes: 120,
      venueIds: [],
      confirmRegeneration: false,
    });

    expect(transaction.match.update).toHaveBeenCalledWith({
      where: { id: 'deleted-match' },
      data: { code: 'M001~deleted~deleted-match' },
    });
    expect(transaction.match.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ code: 'M001' }) }),
    );
    expect(result.matches).toEqual([generated]);
  });
});
