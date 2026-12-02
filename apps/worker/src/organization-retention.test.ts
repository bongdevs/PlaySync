import type { PrismaClient } from '@playsync/database';
import { describe, expect, it, vi } from 'vitest';
import { tmpdir } from 'node:os';
import {
  finalizeScheduledOrganizationDeletions,
  localFileRemover,
} from './organization-retention.js';

describe('organization retention', () => {
  it('archives due organizations and revokes tenant access', async () => {
    const tx = {
      organization: { updateMany: vi.fn().mockResolvedValue({ count: 1 }) },
      organizationMember: { updateMany: vi.fn().mockResolvedValue({ count: 2 }) },
      overlayAccess: { updateMany: vi.fn().mockResolvedValue({ count: 1 }) },
      player: { updateMany: vi.fn().mockResolvedValue({ count: 3 }) },
      official: { updateMany: vi.fn().mockResolvedValue({ count: 1 }) },
      team: { updateMany: vi.fn().mockResolvedValue({ count: 2 }) },
      fileAsset: {
        findMany: vi.fn().mockResolvedValue([
          { storageDriver: 'local', storageKey: 'org/logo.png' },
          { storageDriver: 's3', storageKey: 'org/remote.png' },
        ]),
        updateMany: vi.fn().mockResolvedValue({ count: 2 }),
      },
      $executeRaw: vi.fn().mockResolvedValue(1),
      auditLog: { create: vi.fn().mockResolvedValue({}) },
    };
    const prisma = {
      organization: { findMany: vi.fn().mockResolvedValue([{ id: 'organization-id' }]) },
      $transaction: vi.fn(async (operation: (client: typeof tx) => Promise<void>) => operation(tx)),
    } as unknown as PrismaClient;

    const removeFile = vi.fn().mockResolvedValue(undefined);
    await expect(
      finalizeScheduledOrganizationDeletions(prisma, new Date('2026-08-07T12:00:00Z'), removeFile),
    ).resolves.toBe(1);
    expect(tx.player.updateMany).toHaveBeenCalledWith({
      where: { organizationId: 'organization-id' },
      data: expect.objectContaining({ contactEmail: null, contactPhone: null, dateOfBirth: null }),
    });
    expect(tx.official.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ email: null, phone: null }) }),
    );
    expect(tx.$executeRaw).toHaveBeenCalledOnce();
    expect(tx.fileAsset.updateMany).toHaveBeenCalledOnce();
    expect(removeFile).toHaveBeenCalledTimes(1);
    expect(removeFile).toHaveBeenCalledWith('org/logo.png');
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

  it('refuses storage keys that escape the storage root', async () => {
    const remove = localFileRemover(tmpdir());
    await expect(remove('../outside.txt')).rejects.toThrow('escapes');
    await expect(remove('missing-file-that-does-not-exist.png')).resolves.toBeUndefined();
  });
});
