import { PrismaClient } from '@prisma/client';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const fixturePath = resolve(process.cwd(), '../../storage/qa/runtime-fixture.json');
const resultPath = resolve(process.cwd(), '../../storage/qa/expiry-results.json');
const fixture = JSON.parse(await readFile(fixturePath, 'utf8'));
const prisma = new PrismaClient();
const startedAt = new Date();

try {
  const entitlement = await prisma.tournamentEntitlement.findFirstOrThrow({
    where: { tournamentId: fixture.footballTournamentId, status: 'ACTIVE' },
    orderBy: { createdAt: 'desc' },
  });
  await prisma.tournamentEntitlement.update({
    where: { id: entitlement.id },
    data: { expiresAt: new Date(Date.now() - 1000) },
  });

  const deadline = Date.now() + 70_000;
  let expired;
  while (Date.now() < deadline) {
    expired = await prisma.tournamentEntitlement.findUnique({
      where: { id: entitlement.id },
      select: { status: true },
    });
    if (expired?.status === 'EXPIRED') break;
    await new Promise((resolveWait) => setTimeout(resolveWait, 500));
  }

  const [ledgerCount, auditCount] = await Promise.all([
    prisma.entitlementUsageLedger.count({
      where: { entitlementId: entitlement.id, type: 'EXPIRED' },
    }),
    prisma.auditLog.count({
      where: {
        entityId: entitlement.id,
        entityType: 'TournamentEntitlement',
        action: 'entitlement.expired',
      },
    }),
  ]);
  const result = {
    startedAt: startedAt.toISOString(),
    finishedAt: new Date().toISOString(),
    elapsedMs: Date.now() - startedAt.getTime(),
    status: expired?.status ?? null,
    ledgerCount,
    auditCount,
    passed: expired?.status === 'EXPIRED' && ledgerCount === 1 && auditCount === 1,
    targetMs: 65_000,
  };
  await mkdir(resolve(process.cwd(), '../../storage/qa'), { recursive: true });
  await writeFile(resultPath, JSON.stringify(result, null, 2));
  process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
  if (!result.passed || result.elapsedMs > result.targetMs) process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
