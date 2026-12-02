import { randomUUID } from 'node:crypto';

import { Prisma, PrismaClient } from '@prisma/client';
import { afterAll, describe, expect, it } from 'vitest';

import { buildMatchEvent, buildOutboxEvent, createTestTenantGraph } from '../src/factories.js';

const databaseUrl = process.env.TEST_DATABASE_URL;

if (!databaseUrl) {
  throw new Error('TEST_DATABASE_URL is required for schema integration tests.');
}

const prisma = new PrismaClient({
  datasources: {
    db: { url: databaseUrl },
  },
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe('PostgreSQL domain schema integration', () => {
  it('seeds cricket and football idempotently', async () => {
    const sports = await prisma.sport.findMany({
      where: { code: { in: ['cricket', 'football'] } },
      orderBy: { code: 'asc' },
    });

    expect(sports.map((sport) => sport.code)).toEqual(['cricket', 'football']);
    expect(sports.every((sport) => sport.rulesVersion === 1)).toBe(true);
  });

  it('seeds tournament permissions for all system roles', async () => {
    const roles = await prisma.role.findMany({
      where: { organizationId: null, isSystem: true },
      include: {
        permissions: { include: { permission: true } },
      },
    });
    expect(roles.map((role) => role.code)).toEqual(
      expect.arrayContaining([
        'OWNER',
        'ADMIN',
        'TOURNAMENT_MANAGER',
        'SCORER',
        'STREAM_OPERATOR',
        'TEAM_MANAGER',
        'VIEWER',
      ]),
    );
    const owner = roles.find((role) => role.code === 'OWNER');
    expect(owner?.permissions.map(({ permission }) => permission.code)).toEqual(
      expect.arrayContaining([
        'tournaments.read',
        'tournaments.manage',
        'tournaments.publish',
        'tournaments.assign',
        'tournaments.manage_completed',
      ]),
    );
  });

  it('creates a tenant graph whose owned records are directly scoped', async () => {
    const graph = await createTestTenantGraph(prisma);

    expect(graph.tournament.organizationId).toBe(graph.organization.id);
    expect(graph.setting.organizationId).toBe(graph.organization.id);
    expect(graph.match.organizationId).toBe(graph.organization.id);
    expect(graph.participants.every((item) => item.organizationId === graph.organization.id)).toBe(
      true,
    );
  });

  it('enforces ordered and idempotent append-only match events', async () => {
    const graph = await createTestTenantGraph(prisma);
    const eventData = buildMatchEvent({
      organizationId: graph.organization.id,
      tournamentId: graph.tournament.id,
      matchId: graph.match.id,
      sportId: graph.sport.id,
      sportCode: graph.sport.code,
      actorUserId: graph.user.id,
    });
    const event = await prisma.matchEvent.create({ data: eventData });

    await expect(
      prisma.matchEvent.create({
        data: {
          ...eventData,
          id: randomUUID(),
          commandId: randomUUID(),
          idempotencyKey: randomUUID(),
        },
      }),
    ).rejects.toMatchObject({ code: 'P2002' });

    await expect(
      prisma.matchEvent.create({
        data: {
          ...eventData,
          id: randomUUID(),
          sequence: 2,
          commandId: randomUUID(),
        },
      }),
    ).rejects.toMatchObject({ code: 'P2002' });

    expect(event.sequence).toBe(1);
  });

  it('writes a match event and outbox message atomically', async () => {
    const graph = await createTestTenantGraph(prisma, 'football');
    const eventData = buildMatchEvent({
      organizationId: graph.organization.id,
      tournamentId: graph.tournament.id,
      matchId: graph.match.id,
      sportId: graph.sport.id,
      sportCode: graph.sport.code,
    });

    const result = await prisma.$transaction(async (transaction) => {
      const event = await transaction.matchEvent.create({ data: eventData });
      const outbox = await transaction.outboxEvent.create({
        data: buildOutboxEvent(graph.organization.id, graph.match.id, {
          matchEventId: event.id,
          eventType: 'match.event-appended',
          payload: { matchId: graph.match.id, sequence: event.sequence },
        }),
      });
      return { event, outbox };
    });

    expect(result.outbox.matchEventId).toBe(result.event.id);
    expect(result.outbox.status).toBe('PENDING');
  });

  it('enforces assignment and numeric checks in PostgreSQL', async () => {
    const graph = await createTestTenantGraph(prisma);

    await expect(
      prisma.matchAssignment.create({
        data: {
          id: randomUUID(),
          organizationId: graph.organization.id,
          matchId: graph.match.id,
          type: 'SCORER',
        },
      }),
    ).rejects.toBeInstanceOf(Prisma.PrismaClientUnknownRequestError);

    await expect(
      prisma.matchEvent.create({
        data: buildMatchEvent(
          {
            organizationId: graph.organization.id,
            tournamentId: graph.tournament.id,
            matchId: graph.match.id,
            sportId: graph.sport.id,
            sportCode: graph.sport.code,
          },
          { sequence: 0 },
        ),
      }),
    ).rejects.toBeInstanceOf(Prisma.PrismaClientUnknownRequestError);
  });

  it('enforces global tournament slugs and stores direct assignment scope', async () => {
    const first = await createTestTenantGraph(prisma);
    const second = await createTestTenantGraph(prisma);

    await expect(
      prisma.tournament.create({
        data: {
          organizationId: second.organization.id,
          sportId: second.sport.id,
          name: 'Duplicate public slug',
          slug: first.tournament.slug,
        },
      }),
    ).rejects.toMatchObject({ code: 'P2002' });

    const assignment = await prisma.tournamentAssignment.create({
      data: {
        organizationId: first.organization.id,
        tournamentId: first.tournament.id,
        organizationMemberId: first.member.id,
        type: 'MANAGER',
      },
    });
    expect(assignment.organizationId).toBe(first.organization.id);
    expect(assignment.tournamentId).toBe(first.tournament.id);
    expect(assignment.organizationMemberId).toBe(first.member.id);
  });

  it('allows only one concurrent request to consume the final match credit', async () => {
    const graph = await createTestTenantGraph(prisma);
    const plan = await prisma.entitlementPlan.findUniqueOrThrow({ where: { code: 'FREE' } });
    const entitlement = await prisma.tournamentEntitlement.create({
      data: {
        organizationId: graph.organization.id,
        tournamentId: graph.tournament.id,
        planId: plan.id,
        startsAt: new Date(Date.now() - 60_000),
        expiresAt: new Date(Date.now() + 86_400_000),
        maxMatches: 1,
        entitlements: { max_matches: 1, max_concurrent_live_matches: 1 },
        planVersion: plan.version,
        assignmentType: 'INTEGRATION_TEST',
      },
    });
    const secondMatch = await prisma.match.create({
      data: {
        organizationId: graph.organization.id,
        tournamentId: graph.tournament.id,
        sportId: graph.sport.id,
        code: `M-${randomUUID()}`,
        status: 'READY',
      },
    });
    const consume = (matchId: string) =>
      prisma.$transaction(async (tx) => {
        await tx.$executeRaw(
          Prisma.sql`SELECT pg_advisory_xact_lock(hashtextextended(${graph.tournament.id}, 0))`,
        );
        const used = await tx.entitlementUsageLedger.count({
          where: { entitlementId: entitlement.id, type: 'MATCH_STARTED', matchDelta: { gt: 0 } },
        });
        if (used >= 1) throw new Error('MATCH_LIMIT_REACHED');
        return tx.entitlementUsageLedger.create({
          data: {
            organizationId: graph.organization.id,
            tournamentId: graph.tournament.id,
            entitlementId: entitlement.id,
            matchId,
            type: 'MATCH_STARTED',
            matchDelta: 1,
            usedMatchesAfter: used + 1,
            idempotencyKey: `concurrent-start:${matchId}`,
          },
        });
      });
    const results = await Promise.allSettled([consume(graph.match.id), consume(secondMatch.id)]);

    expect(results.filter(({ status }) => status === 'fulfilled')).toHaveLength(1);
    expect(results.filter(({ status }) => status === 'rejected')).toHaveLength(1);
    expect(
      await prisma.entitlementUsageLedger.count({
        where: { entitlementId: entitlement.id, type: 'MATCH_STARTED' },
      }),
    ).toBe(1);
  });

  it('normalizes an idempotent local payment activation into one purchase and payment', async () => {
    const graph = await createTestTenantGraph(prisma);
    const plan = await prisma.entitlementPlan.findUniqueOrThrow({ where: { code: 'STARTER' } });
    const idempotencyKey = `payment-activation:${randomUUID()}`;
    const activate = () =>
      prisma
        .$transaction(async (tx) => {
          const existing = await tx.purchase.findUnique({ where: { idempotencyKey } });
          if (existing) return existing;
          const purchase = await tx.purchase.create({
            data: {
              organizationId: graph.organization.id,
              tournamentId: graph.tournament.id,
              planId: plan.id,
              purchaserUserId: graph.user.id,
              status: 'COMPLETED',
              amountMinor: 0,
              currency: 'BDT',
              idempotencyKey,
              completedAt: new Date(),
            },
          });
          await tx.paymentRecord.create({
            data: {
              purchaseId: purchase.id,
              provider: 'fake',
              providerReference: `fake_${idempotencyKey}`,
              status: 'SUCCEEDED',
              amountMinor: 0,
              currency: 'BDT',
              paidAt: new Date(),
            },
          });
          return purchase;
        })
        .catch(async (error: unknown) => {
          if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002')
            return prisma.purchase.findUniqueOrThrow({ where: { idempotencyKey } });
          throw error;
        });

    const [first, second] = await Promise.all([activate(), activate()]);
    expect(first.id).toBe(second.id);
    expect(await prisma.purchase.count({ where: { idempotencyKey } })).toBe(1);
    expect(await prisma.paymentRecord.count({ where: { purchaseId: first.id } })).toBe(1);
  });

  it('expires a package once under concurrent expiry workers', async () => {
    const graph = await createTestTenantGraph(prisma);
    const plan = await prisma.entitlementPlan.findUniqueOrThrow({ where: { code: 'FREE' } });
    const entitlement = await prisma.tournamentEntitlement.create({
      data: {
        organizationId: graph.organization.id,
        tournamentId: graph.tournament.id,
        planId: plan.id,
        startsAt: new Date(Date.now() - 172_800_000),
        expiresAt: new Date(Date.now() - 86_400_000),
        maxMatches: plan.maxMatches,
        entitlements: plan.entitlements as Prisma.InputJsonValue,
        planVersion: plan.version,
        assignmentType: 'EXPIRY_INTEGRATION_TEST',
      },
    });
    const expire = () =>
      prisma.$transaction(async (tx) => {
        const result = await tx.tournamentEntitlement.updateMany({
          where: { id: entitlement.id, status: 'ACTIVE', expiresAt: { lte: new Date() } },
          data: { status: 'EXPIRED' },
        });
        if (!result.count) return false;
        await tx.entitlementUsageLedger.create({
          data: {
            organizationId: graph.organization.id,
            tournamentId: graph.tournament.id,
            entitlementId: entitlement.id,
            type: 'EXPIRED',
            usedMatchesAfter: 0,
            idempotencyKey: `expiry:${entitlement.id}`,
          },
        });
        return true;
      });

    const results = await Promise.all([expire(), expire()]);
    expect(results.filter(Boolean)).toHaveLength(1);
    expect(
      await prisma.entitlementUsageLedger.count({
        where: { entitlementId: entitlement.id, type: 'EXPIRED' },
      }),
    ).toBe(1);
  });

  it('claims and publishes an outbox record without losing its source event link', async () => {
    const graph = await createTestTenantGraph(prisma);
    const event = await prisma.matchEvent.create({
      data: buildMatchEvent({
        organizationId: graph.organization.id,
        tournamentId: graph.tournament.id,
        matchId: graph.match.id,
        sportId: graph.sport.id,
        sportCode: graph.sport.code,
      }),
    });
    const outbox = await prisma.outboxEvent.create({
      data: buildOutboxEvent(graph.organization.id, graph.match.id, {
        matchEventId: event.id,
        eventType: 'match.event.accepted',
      }),
    });
    const claimed = await prisma.outboxEvent.updateMany({
      where: { id: outbox.id, status: 'PENDING' },
      data: { status: 'PROCESSING', attempts: { increment: 1 } },
    });
    expect(claimed.count).toBe(1);
    const published = await prisma.outboxEvent.update({
      where: { id: outbox.id },
      data: { status: 'PUBLISHED', publishedAt: new Date() },
    });
    expect(published).toMatchObject({
      matchEventId: event.id,
      status: 'PUBLISHED',
      attempts: 1,
    });
  });
});
