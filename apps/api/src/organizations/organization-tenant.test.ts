import { describe, expect, it, vi } from 'vitest';
import { OrganizationService } from './organization.service.js';

process.env.AUTH_TOKEN_SECRET = 'organization-tenant-test-secret-at-least-32-characters';

describe('OrganizationService tenant authorization', () => {
  it('always scopes membership lookup by the requested tenant and active organization', async () => {
    const findFirst = vi.fn().mockResolvedValue(null);
    const service = new OrganizationService(
      { organizationMember: { findFirst } } as never,
      {} as never,
      {} as never,
    );

    await expect(
      service.assertPermissions('user-a', 'organization-b', ['organization.read']),
    ).rejects.toMatchObject({ response: { code: 'ORGANIZATION_NOT_FOUND' } });
    expect(findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          userId: 'user-a',
          organizationId: 'organization-b',
          status: 'ACTIVE',
          organization: { status: 'ACTIVE', deletedAt: null },
        }),
      }),
    );
  });

  it('does not accept permissions granted in another tenant', async () => {
    const service = new OrganizationService(
      {
        organizationMember: {
          findFirst: vi.fn().mockResolvedValue({
            roles: [{ role: { permissions: [{ permission: { code: 'matches.score' } }] } }],
          }),
        },
      } as never,
      {} as never,
      {} as never,
    );
    await expect(
      service.assertPermissions('user-a', 'organization-b', ['organization.update']),
    ).rejects.toMatchObject({ response: { code: 'PERMISSION_DENIED' } });
  });
});

function memberWith(codes: string[]) {
  return {
    id: 'member-a',
    organizationId: 'organization-a',
    roles: [{ role: { permissions: codes.map((code) => ({ permission: { code } })) } }],
  };
}

describe('OrganizationService scoring authorization', () => {
  it('lets fixture managers score any match without an assignment', async () => {
    const count = vi.fn();
    const service = new OrganizationService(
      {
        organizationMember: {
          findFirst: vi.fn().mockResolvedValue(memberWith(['matches.score', 'fixtures.manage'])),
        },
        match: { count },
      } as never,
      {} as never,
      {} as never,
    );
    await expect(
      service.assertCanScoreMatch('user-a', 'organization-a', 'tournament-a', 'match-a'),
    ).resolves.toMatchObject({ id: 'member-a' });
    expect(count).not.toHaveBeenCalled();
  });

  it('rejects a scorer who is not assigned to the match or its tournament', async () => {
    const count = vi.fn().mockResolvedValue(0);
    const service = new OrganizationService(
      {
        organizationMember: { findFirst: vi.fn().mockResolvedValue(memberWith(['matches.score'])) },
        match: { count },
      } as never,
      {} as never,
      {} as never,
    );
    await expect(
      service.assertCanScoreMatch('user-a', 'organization-a', 'tournament-a', 'match-a'),
    ).rejects.toMatchObject({ response: { code: 'SCORER_NOT_ASSIGNED' } });
    expect(count).toHaveBeenCalledWith({
      where: expect.objectContaining({
        id: 'match-a',
        organizationId: 'organization-a',
        tournamentId: 'tournament-a',
        deletedAt: null,
      }),
    });
  });

  it('accepts an assigned scorer', async () => {
    const service = new OrganizationService(
      {
        organizationMember: { findFirst: vi.fn().mockResolvedValue(memberWith(['matches.score'])) },
        match: { count: vi.fn().mockResolvedValue(1) },
      } as never,
      {} as never,
      {} as never,
    );
    await expect(
      service.assertCanScoreMatch('user-a', 'organization-a', 'tournament-a', 'match-a'),
    ).resolves.toMatchObject({ id: 'member-a' });
  });

  it('denies members without the scoring permission before checking assignments', async () => {
    const count = vi.fn();
    const service = new OrganizationService(
      {
        organizationMember: { findFirst: vi.fn().mockResolvedValue(memberWith(['fixtures.read'])) },
        match: { count },
      } as never,
      {} as never,
      {} as never,
    );
    await expect(
      service.assertCanScoreMatch('user-a', 'organization-a', 'tournament-a', 'match-a'),
    ).rejects.toMatchObject({ response: { code: 'PERMISSION_DENIED' } });
    expect(count).not.toHaveBeenCalled();
  });

  it('reports scoring scope per organization', async () => {
    const service = new OrganizationService(
      {
        organizationMember: {
          findMany: vi.fn().mockResolvedValue([
            { ...memberWith(['matches.score', 'fixtures.manage']), id: 'm1', organizationId: 'o1' },
            { ...memberWith(['matches.score']), id: 'm2', organizationId: 'o2' },
            { ...memberWith(['fixtures.read']), id: 'm3', organizationId: 'o3' },
          ]),
        },
      } as never,
      {} as never,
      {} as never,
    );
    await expect(service.scoringScopes('user-a')).resolves.toEqual([
      { memberId: 'm1', organizationId: 'o1', scope: 'all' },
      { memberId: 'm2', organizationId: 'o2', scope: 'assigned' },
    ]);
  });
});
