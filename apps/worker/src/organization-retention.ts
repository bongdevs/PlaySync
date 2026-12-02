import { unlink } from 'node:fs/promises';
import { resolve, sep } from 'node:path';
import type { PrismaClient } from '@playsync/database';
import type { WorkerDependency } from './worker-runtime.js';

/** Removes one stored file; must tolerate files that are already gone. */
export type FileRemover = (storageKey: string) => Promise<void>;

/** Deletes files under the local storage root, refusing any key that escapes it. */
export function localFileRemover(storageRoot: string): FileRemover {
  const root = resolve(storageRoot);
  return async (storageKey) => {
    const target = resolve(root, storageKey);
    if (!target.startsWith(`${root}${sep}`)) throw new Error('Storage key escapes the root.');
    await unlink(target).catch((error: NodeJS.ErrnoException) => {
      if (error.code !== 'ENOENT') throw error;
    });
  };
}

/**
 * Finalizes organizations whose recovery window has passed. Access is revoked and personal data
 * is anonymized in one transaction; sporting results, financial records and audit history are
 * retained. Stored files are deleted after the transaction commits.
 */
export async function finalizeScheduledOrganizationDeletions(
  prisma: PrismaClient,
  now = new Date(),
  removeFile?: FileRemover,
) {
  const organizations = await prisma.organization.findMany({
    where: { deletionScheduledFor: { lte: now }, deletedAt: null },
    select: { id: true },
    take: 10,
  });
  for (const { id } of organizations) {
    const purgedFiles = await prisma.$transaction(async (tx) => {
      const claimed = await tx.organization.updateMany({
        where: { id, deletionScheduledFor: { lte: now }, deletedAt: null },
        data: {
          status: 'ARCHIVED',
          deletedAt: now,
          deletionRequestedAt: null,
          deletionScheduledFor: null,
        },
      });
      if (!claimed.count) return [];
      await tx.organizationMember.updateMany({
        where: { organizationId: id, deletedAt: null },
        data: { status: 'LEFT', deletedAt: now },
      });
      await tx.overlayAccess.updateMany({
        where: { organizationId: id, enabled: true },
        data: { enabled: false, revokedAt: now },
      });
      // Player names stay so published results remain meaningful; contact and identity
      // details are removed.
      const players = await tx.player.updateMany({
        where: { organizationId: id },
        data: {
          nameBn: null,
          dateOfBirth: null,
          externalRef: null,
          contactEmail: null,
          contactPhone: null,
          profilePhotoFileId: null,
          privacy: {},
          metadata: {},
        },
      });
      const officials = await tx.official.updateMany({
        where: { organizationId: id },
        data: { email: null, phone: null, metadata: {} },
      });
      await tx.team.updateMany({
        where: { organizationId: id },
        data: { managerName: null, managerEmail: null, managerPhone: null },
      });
      const invitations = await tx.$executeRaw`
        UPDATE "OrganizationInvitation"
        SET "email" = 'redacted-' || "id"::text || '@deleted.invalid',
            "revokedAt" = COALESCE("revokedAt", ${now}),
            "updatedAt" = ${now}
        WHERE "organizationId" = ${id}::uuid`;
      const files = await tx.fileAsset.findMany({
        where: { organizationId: id, deletedAt: null },
        select: { storageDriver: true, storageKey: true },
      });
      await tx.fileAsset.updateMany({
        where: { organizationId: id, deletedAt: null },
        data: { deletedAt: now },
      });
      await tx.auditLog.create({
        data: {
          organizationId: id,
          actorType: 'SYSTEM',
          action: 'organization.deletion_finalized',
          entityType: 'Organization',
          entityId: id,
          metadata: {
            retained: 'sporting results, financial records and audit history',
            anonymized: {
              players: players.count,
              officials: officials.count,
              invitations,
              files: files.length,
            },
            finalizedAt: now.toISOString(),
          },
        },
      });
      return files;
    });
    if (!removeFile) continue;
    for (const file of purgedFiles) {
      if (file.storageDriver !== 'local') continue;
      // Best effort: the database is already authoritative; a leftover file is logged, not fatal.
      await removeFile(file.storageKey).catch((error: unknown) => {
        console.error(
          JSON.stringify({
            service: 'playsync-worker',
            event: 'organization_file_purge_failed',
            organizationId: id,
            message: error instanceof Error ? error.message : 'Unknown error',
          }),
        );
      });
    }
  }
  return organizations.length;
}

export function organizationRetentionDependency(
  prisma: PrismaClient,
  removeFile?: FileRemover,
): WorkerDependency {
  let timer: ReturnType<typeof setInterval> | undefined;
  const run = () => finalizeScheduledOrganizationDeletions(prisma, new Date(), removeFile);
  return {
    connect: async () => {
      await run();
      timer = setInterval(() => void run(), 60_000);
      timer.unref();
    },
    disconnect: () => {
      if (timer) clearInterval(timer);
      return Promise.resolve();
    },
  };
}
