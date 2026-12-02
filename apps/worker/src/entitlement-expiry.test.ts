import { describe, expect, it, vi } from 'vitest';
import { expireEntitlements } from './entitlement-expiry.js';

describe('package expiry job', () => {
  it('expires each due entitlement once and records rebuildable ledger and audit entries', async () => {
    const due = {
      id: '11111111-1111-4111-8111-111111111111',
      organizationId: '22222222-2222-4222-8222-222222222222',
      tournamentId: '33333333-3333-4333-8333-333333333333',
    };
    const updateMany = vi.fn().mockResolvedValue({ count: 1 });
    const ledgerCreate = vi.fn().mockResolvedValue({});
    const auditCreate = vi.fn().mockResolvedValue({});
    const transaction = vi.fn(async (work: (tx: unknown) => Promise<void>) =>
      work({
        tournamentEntitlement: { updateMany },
        entitlementUsageLedger: {
          count: vi.fn().mockResolvedValue(2),
          create: ledgerCreate,
        },
        auditLog: { create: auditCreate },
      }),
    );
    const prisma = {
      tournamentEntitlement: { findMany: vi.fn().mockResolvedValue([due]) },
      $transaction: transaction,
    };

    await expect(
      expireEntitlements(prisma as never, new Date('2026-07-29T00:00:00.000Z')),
    ).resolves.toBe(1);
    expect(updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ id: due.id, status: 'ACTIVE' }),
        data: { status: 'EXPIRED' },
      }),
    );
    expect(ledgerCreate).toHaveBeenCalledWith({
      data: expect.objectContaining({
        entitlementId: due.id,
        type: 'EXPIRED',
        usedMatchesAfter: 2,
        idempotencyKey: `expiry:${due.id}`,
      }),
    });
    expect(auditCreate).toHaveBeenCalledOnce();
  });

  it('does not duplicate ledger history when another worker won the update race', async () => {
    const ledgerCreate = vi.fn();
    const auditCreate = vi.fn();
    const prisma = {
      tournamentEntitlement: {
        findMany: vi.fn().mockResolvedValue([
          {
            id: '11111111-1111-4111-8111-111111111111',
            organizationId: '22222222-2222-4222-8222-222222222222',
            tournamentId: '33333333-3333-4333-8333-333333333333',
          },
        ]),
      },
      $transaction: async (work: (tx: unknown) => Promise<void>) =>
        work({
          tournamentEntitlement: { updateMany: vi.fn().mockResolvedValue({ count: 0 }) },
          entitlementUsageLedger: { count: vi.fn(), create: ledgerCreate },
          auditLog: { create: auditCreate },
        }),
    };

    await expect(expireEntitlements(prisma as never)).resolves.toBe(0);
    expect(ledgerCreate).not.toHaveBeenCalled();
    expect(auditCreate).not.toHaveBeenCalled();
  });
});
