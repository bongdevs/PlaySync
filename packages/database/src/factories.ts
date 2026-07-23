import { randomUUID } from 'node:crypto';

import { ActorType, MatchParticipantSide, Prisma, type PrismaClient } from '@prisma/client';

type FactoryOverrides<T> = Partial<T>;

let factorySequence = 0;

function nextLabel(prefix: string) {
  factorySequence += 1;
  return `${prefix}-${factorySequence}-${randomUUID().slice(0, 8)}`;
}

export function buildUser(
  overrides: FactoryOverrides<Prisma.UserUncheckedCreateInput> = {},
): Prisma.UserUncheckedCreateInput {
  const label = nextLabel('user');
  return {
    id: randomUUID(),
    email: `${label}@example.test`,
    displayName: `Test ${label}`,
    status: 'ACTIVE',
    emailVerifiedAt: new Date(),
    ...overrides,
  };
}

export function buildOrganization(
  overrides: FactoryOverrides<Prisma.OrganizationUncheckedCreateInput> = {},
): Prisma.OrganizationUncheckedCreateInput {
  const label = nextLabel('organization');
  return {
    id: randomUUID(),
    name: `Test ${label}`,
    slug: label,
    ...overrides,
  };
}

export function buildTournament(
  organizationId: string,
  sportId: string,
  overrides: FactoryOverrides<Prisma.TournamentUncheckedCreateInput> = {},
): Prisma.TournamentUncheckedCreateInput {
  const label = nextLabel('tournament');
  return {
    id: randomUUID(),
    organizationId,
    sportId,
    name: `Test ${label}`,
    slug: label,
    ...overrides,
  };
}

export function buildMatch(
  organizationId: string,
  tournamentId: string,
  sportId: string,
  overrides: FactoryOverrides<Prisma.MatchUncheckedCreateInput> = {},
): Prisma.MatchUncheckedCreateInput {
  return {
    id: randomUUID(),
    organizationId,
    tournamentId,
    sportId,
    code: nextLabel('match'),
    ...overrides,
  };
}

export function buildMatchEvent(
  input: {
    organizationId: string;
    tournamentId: string;
    matchId: string;
    sportId: string;
    sportCode: string;
    actorUserId?: string;
  },
  overrides: FactoryOverrides<Prisma.MatchEventUncheckedCreateInput> = {},
): Prisma.MatchEventUncheckedCreateInput {
  return {
    id: randomUUID(),
    organizationId: input.organizationId,
    tournamentId: input.tournamentId,
    matchId: input.matchId,
    sportId: input.sportId,
    sportCode: input.sportCode,
    sequence: 1,
    commandId: randomUUID(),
    eventType: 'MATCH_CREATED',
    eventVersion: 1,
    actorType: input.actorUserId ? ActorType.USER : ActorType.SYSTEM,
    payload: { source: 'test-factory' },
    occurredAt: new Date(),
    idempotencyKey: randomUUID(),
    ...(input.actorUserId ? { actorUserId: input.actorUserId } : {}),
    ...overrides,
  };
}

export function buildOutboxEvent(
  organizationId: string,
  aggregateId: string,
  overrides: FactoryOverrides<Prisma.OutboxEventUncheckedCreateInput> = {},
): Prisma.OutboxEventUncheckedCreateInput {
  return {
    id: randomUUID(),
    organizationId,
    aggregateType: 'MATCH',
    aggregateId,
    eventType: 'match.created',
    payload: { source: 'test-factory' },
    ...overrides,
  };
}

export async function createTestTenantGraph(
  prisma: PrismaClient,
  sportCode: 'cricket' | 'football' = 'cricket',
) {
  const sport = await prisma.sport.findUniqueOrThrow({ where: { code: sportCode } });
  const user = await prisma.user.create({ data: buildUser() });
  const organization = await prisma.organization.create({ data: buildOrganization() });
  const member = await prisma.organizationMember.create({
    data: {
      id: randomUUID(),
      organizationId: organization.id,
      userId: user.id,
      status: 'ACTIVE',
    },
  });
  const tournament = await prisma.tournament.create({
    data: buildTournament(organization.id, sport.id),
  });
  const setting = await prisma.tournamentSetting.create({
    data: {
      id: randomUUID(),
      organizationId: organization.id,
      tournamentId: tournament.id,
    },
  });
  const homeTeam = await prisma.team.create({
    data: {
      id: randomUUID(),
      organizationId: organization.id,
      name: 'Home Test Team',
      slug: nextLabel('home-team'),
    },
  });
  const awayTeam = await prisma.team.create({
    data: {
      id: randomUUID(),
      organizationId: organization.id,
      name: 'Away Test Team',
      slug: nextLabel('away-team'),
    },
  });
  const match = await prisma.match.create({
    data: buildMatch(organization.id, tournament.id, sport.id),
  });
  const participants = await prisma.$transaction([
    prisma.matchParticipant.create({
      data: {
        id: randomUUID(),
        organizationId: organization.id,
        matchId: match.id,
        teamId: homeTeam.id,
        side: MatchParticipantSide.HOME,
      },
    }),
    prisma.matchParticipant.create({
      data: {
        id: randomUUID(),
        organizationId: organization.id,
        matchId: match.id,
        teamId: awayTeam.id,
        side: MatchParticipantSide.AWAY,
        displayOrder: 1,
      },
    }),
  ]);

  return {
    sport,
    user,
    organization,
    member,
    tournament,
    setting,
    homeTeam,
    awayTeam,
    match,
    participants,
  };
}
