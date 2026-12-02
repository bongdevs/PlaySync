import type { PrismaClient } from '@playsync/database';
import type { WorkerDependency } from './worker-runtime.js';

export async function finalizeScheduledOrganizationDeletions(
  prisma: PrismaClient,
  now = new Date(),
) {
  const organizations = await prisma.organization.findMany({
    where: { deletionScheduledFor: { lte: now }, deletedAt: null },
    select: { id: true },
    take: 10,
  });
  for (const { id } of organizations) {
    await prisma.$transaction(async (tx) => {
      const claimed = await tx.organization.updateMany({
        where: { id, deletionScheduledFor: { lte: now }, deletedAt: null },
        data: {
          status: 'ARCHIVED',
          deletedAt: now,
          deletionRequestedAt: null,
          deletionScheduledFor: null,
        },
      });
      if (!claimed.count) return;
      await tx.organizationMember.updateMany({
        where: { organizationId: id, deletedAt: null },
        data: { status: 'LEFT', deletedAt: now },
      });
      await tx.overlayAccess.updateMany({
        where: { organizationId: id, enabled: true },
        data: { enabled: false, revokedAt: now },
      });
      await tx.auditLog.create({
        data: {
          organizationId: id,
          actorType: 'SYSTEM',
          action: 'organization.deletion_finalized',
          entityType: 'Organization',
          entityId: id,
          metadata: { retained: 'audit and scoring history', finalizedAt: now.toISOString() },
        },
      });
    });
  }
  return organizations.length;
}

export function organizationRetentionDependency(prisma: PrismaClient): WorkerDependency {
  let timer: ReturnType<typeof setInterval> | undefined;
  return {
    connect: async () => {
      await finalizeScheduledOrganizationDeletions(prisma);
      timer = setInterval(() => void finalizeScheduledOrganizationDeletions(prisma), 60_000);
      timer.unref();
    },
    disconnect: () => {
      if (timer) clearInterval(timer);
      return Promise.resolve();
    },
  };
}
