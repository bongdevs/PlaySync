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

describe('OrganizationService ownership transfer', () => {
  function serviceWith({
    actorRoles = ['OWNER'],
    passwordOk = true,
    target = { id: 'member-b' } as { id: string } | null,
  } = {}) {
    const deleteMany = vi.fn().mockReturnValue('deleteMany');
    const createMany = vi.fn().mockReturnValue('createMany');
    const transaction = vi.fn().mockResolvedValue([]);
    const auditCreate = vi.fn();
    const database = {
      organizationMember: {
        findFirstOrThrow: vi
          .fn()
          .mockResolvedValueOnce({ roles: actorRoles.map((code) => ({ role: { code } })) })
          .mockResolvedValueOnce({ id: 'member-a', user: { passwordHash: 'hash' } }),
        findFirst: vi.fn().mockResolvedValue(target),
      },
      role: {
        findFirstOrThrow: vi.fn(({ where }: { where: { code: string } }) =>
          Promise.resolve({ id: `role-${where.code}` }),
        ),
      },
      organizationMemberRole: { deleteMany, createMany },
      auditLog: { create: auditCreate },
      $transaction: transaction,
    };
    const crypto = { verifyPassword: vi.fn().mockResolvedValue(passwordOk) };
    return {
      service: new OrganizationService(database as never, crypto as never, {} as never),
      createMany,
      transaction,
      auditCreate,
    };
  }

  it('makes the target the owner and the previous owner an admin atomically', async () => {
    const { service, createMany, transaction, auditCreate } = serviceWith();
    await expect(
      service.transferOwnership('user-a', 'organization-a', 'member-b', 'secret'),
    ).resolves.toEqual({ transferred: true, newOwnerMemberId: 'member-b' });
    expect(transaction).toHaveBeenCalledWith(['deleteMany', 'createMany']);
    expect(createMany).toHaveBeenCalledWith({
      data: [
        { organizationMemberId: 'member-b', roleId: 'role-OWNER' },
        { organizationMemberId: 'member-a', roleId: 'role-ADMIN' },
      ],
    });
    expect(auditCreate).toHaveBeenCalledWith({
      data: expect.objectContaining({ action: 'organization.ownership_transferred' }),
    });
  });

  it('requires the actor to be an owner', async () => {
    const { service, transaction } = serviceWith({ actorRoles: ['ADMIN'] });
    await expect(
      service.transferOwnership('user-a', 'organization-a', 'member-b', 'secret'),
    ).rejects.toMatchObject({ response: { code: 'OWNER_REQUIRED' } });
    expect(transaction).not.toHaveBeenCalled();
  });

  it('rejects a wrong password without changing roles', async () => {
    const { service, transaction } = serviceWith({ passwordOk: false });
    await expect(
      service.transferOwnership('user-a', 'organization-a', 'member-b', 'wrong'),
    ).rejects.toMatchObject({ response: { code: 'REAUTHENTICATION_FAILED' } });
    expect(transaction).not.toHaveBeenCalled();
  });

  it('rejects transferring to yourself', async () => {
    const { service } = serviceWith();
    await expect(
      service.transferOwnership('user-a', 'organization-a', 'member-a', 'secret'),
    ).rejects.toMatchObject({ response: { code: 'OWNERSHIP_TRANSFER_SELF' } });
  });

  it('does not reveal members of other organizations', async () => {
    const { service, transaction } = serviceWith({ target: null });
    await expect(
      service.transferOwnership('user-a', 'organization-a', 'member-x', 'secret'),
    ).rejects.toBeInstanceOf(Error);
    expect(transaction).not.toHaveBeenCalled();
  });
});
