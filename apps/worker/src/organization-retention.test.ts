import type { PrismaClient } from '@playsync/database';
import { describe, expect, it, vi } from 'vitest';
import { finalizeScheduledOrganizationDeletions } from './organization-retention.js';

describe('organization retention', () => {
  it('archives due organizations and revokes tenant access', async () => {
    const tx = {
      organization: { updateMany: vi.fn().mockResolvedValue({ count: 1 }) },
      organizationMember: { updateMany: vi.fn().mockResolvedValue({ count: 2 }) },
      overlayAccess: { updateMany: vi.fn().mockResolvedValue({ count: 1 }) },
      auditLog: { create: vi.fn().mockResolvedValue({}) },
    };
    const prisma = {
      organization: { findMany: vi.fn().mockResolvedValue([{ id: 'organization-id' }]) },
      $transaction: vi.fn(async (operation: (client: typeof tx) => Promise<void>) => operation(tx)),
    } as unknown as PrismaClient;

    await expect(
      finalizeScheduledOrganizationDeletions(prisma, new Date('2026-08-07T12:00:00Z')),
    ).resolves.toBe(1);
    expect(tx.organizationMember.updateMany).toHaveBeenCalledOnce();
    expect(tx.overlayAccess.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ enabled: false }) }),
    );
    expect(tx.auditLog.create).toHaveBeenCalledOnce();
  });

  it('does not alter organizations outside the due query', async () => {
    const transaction = vi.fn();
    const prisma = {
      organization: { findMany: vi.fn().mockResolvedValue([]) },
      $transaction: transaction,
    } as unknown as PrismaClient;
    await expect(finalizeScheduledOrganizationDeletions(prisma)).resolves.toBe(0);
    expect(transaction).not.toHaveBeenCalled();
  });
});
