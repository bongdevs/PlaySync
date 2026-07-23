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
});
