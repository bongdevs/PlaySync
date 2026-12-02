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
