import type { PrismaClient } from '@playsync/database';
import type { WorkerDependency } from './worker-runtime.js';

export async function expireEntitlements(prisma: PrismaClient, now = new Date()) {
  const due = await prisma.tournamentEntitlement.findMany({
    where: { status: 'ACTIVE', expiresAt: { lte: now } },
    select: { id: true, organizationId: true, tournamentId: true },
  });
  let expired = 0;
  for (const item of due) {
    await prisma.$transaction(async (tx) => {
      const result = await tx.tournamentEntitlement.updateMany({
        where: { id: item.id, status: 'ACTIVE', expiresAt: { lte: now } },
        data: { status: 'EXPIRED' },
      });
      if (!result.count) return;
      const usedMatchesAfter = await tx.entitlementUsageLedger.count({
        where: { tournamentId: item.tournamentId, type: 'MATCH_STARTED', matchDelta: { gt: 0 } },
      });
      await tx.entitlementUsageLedger.create({
        data: {
          organizationId: item.organizationId,
          tournamentId: item.tournamentId,
          entitlementId: item.id,
          type: 'EXPIRED',
          usedMatchesAfter,
          idempotencyKey: `expiry:${item.id}`,
          reason: 'Validity period elapsed',
        },
      });
      await tx.auditLog.create({
        data: {
          organizationId: item.organizationId,
          tournamentId: item.tournamentId,
          actorType: 'SYSTEM',
          action: 'entitlement.expired',
          entityType: 'TournamentEntitlement',
          entityId: item.id,
          metadata: { worker: 'entitlement-expiry' },
        },
      });
      expired++;
    });
  }
  return expired;
}

export function entitlementExpiryDependency(
  prisma: PrismaClient,
  intervalMs = 60_000,
): WorkerDependency {
  let timer: NodeJS.Timeout | undefined;
  const run = () =>
    expireEntitlements(prisma).catch(async (error: unknown) => {
      const message = error instanceof Error ? error.message : 'Unknown error';
      console.error(
        JSON.stringify({
          service: 'playsync-worker',
          event: 'entitlement_expiry_failed',
          message,
        }),
      );
      await prisma.backgroundJobFailure
        .create({
          data: {
            jobType: 'entitlement-expiry',
            errorMessage: message.slice(0, 2000),
            payloadSummary: { localWorker: true },
          },
        })
        .catch(() => undefined);
    });
  return {
    connect: async () => {
      await run();
      timer = setInterval(() => void run(), intervalMs);
      timer.unref();
    },
    disconnect: () => {
      if (timer) clearInterval(timer);
    },
  };
}
