import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@playsync/database';
import { randomUUID } from 'node:crypto';
import {
  detectConflicts,
  doubleRoundRobin,
  knockout,
  roundRobin,
  singleMatch,
  type Fixture,
} from '@playsync/fixture-engine';
import { DatabaseService } from '../database/database.service.js';
import { OrganizationService } from '../organizations/organization.service.js';
import type { GenerateInput, MatchInput } from './fixture.schemas.js';

@Injectable()
export class FixtureService {
  constructor(
    private readonly database: DatabaseService,
    private readonly organizations: OrganizationService,
  ) {}

  private notFound() {
    return new NotFoundException({ code: 'MATCH_NOT_FOUND', message: 'Match not found.' });
  }
  private async auth(userId: string, organizationId: string, write = false) {
    return this.organizations.assertPermissions(userId, organizationId, [
      write ? 'fixtures.manage' : 'fixtures.read',
    ]);
  }
  private async tournament(organizationId: string, tournamentId: string) {
    const item = await this.database.tournament.findFirst({
      where: { id: tournamentId, organizationId, deletedAt: null },
      select: { id: true, sportId: true, status: true, visibility: true, slug: true, name: true },
    });
    if (!item)
      throw new NotFoundException({
        code: 'TOURNAMENT_NOT_FOUND',
        message: 'Tournament not found.',
      });
    return item;
  }
  private async teams(organizationId: string, ids: string[]) {
    const teams = await this.database.team.findMany({
      where: { organizationId, id: { in: ids }, deletedAt: null },
      select: { id: true, name: true },
    });
    if (teams.length !== ids.length)
      throw new BadInput('Every fixture team must belong to the organization.');
    return teams;
  }

  async list(
    userId: string,
    organizationId: string,
    tournamentId: string,
    page: number,
    pageSize: number,
    search?: string,
  ) {
    await this.auth(userId, organizationId);
    await this.tournament(organizationId, tournamentId);
    const where = {
      organizationId,
      tournamentId,
      deletedAt: null,
      ...(search
        ? {
            OR: [
              { code: { contains: search, mode: 'insensitive' as const } },
              { name: { contains: search, mode: 'insensitive' as const } },
              { roundLabel: { contains: search, mode: 'insensitive' as const } },
            ],
          }
        : {}),
    };
    const [total, items] = await Promise.all([
      this.database.match.count({ where }),
      this.database.match.findMany({
        where,
        skip: (page - 1) * pageSize,
        take: pageSize,
        orderBy: [{ scheduledAt: 'asc' }, { code: 'asc' }],
        include: {
          participants: {
            where: { deletedAt: null },
            include: { team: { select: { id: true, name: true, shortName: true } } },
          },
          venue: { select: { id: true, name: true } },
          dependenciesTo: true,
          assignments: {
            where: { deletedAt: null },
            include: { official: { select: { id: true, displayName: true, type: true } } },
          },
        },
      }),
    ]);
    return { items, page, pageSize, total, pageCount: Math.ceil(total / pageSize) };
  }

  async create(userId: string, organizationId: string, tournamentId: string, input: MatchInput) {
    await this.auth(userId, organizationId, true);
    const tournament = await this.tournament(organizationId, tournamentId);
    if (input.homeTeamId === input.awayTeamId) throw new BadInput('A team cannot play itself.');
    await this.teams(organizationId, [input.homeTeamId, input.awayTeamId]);
    await this.ensureConflicts(organizationId, tournamentId, input.scheduledAt, input.venueId, [
      input.homeTeamId,
      input.awayTeamId,
    ]);
    try {
      const match = await this.database.match.create({
        data: {
          organizationId,
          tournamentId,
          sportId: tournament.sportId,
          code: input.code,
          name: input.name ?? null,
          roundLabel: input.roundLabel ?? null,
          scheduledAt: input.scheduledAt ?? null,
          venueId: input.venueId ?? null,
          visibility: input.visibility,
          isManuallyEdited: true,
          participants: {
            create: [
              { organizationId, teamId: input.homeTeamId, side: 'HOME', displayOrder: 0 },
              { organizationId, teamId: input.awayTeamId, side: 'AWAY', displayOrder: 1 },
            ],
          },
        },
        include: { participants: true },
      });
      await this.audit(organizationId, userId, 'match.created', match.id, input);
      return match;
    } catch (error) {
      this.unique(error, 'MATCH_CODE_EXISTS');
    }
  }

  async update(
    userId: string,
    organizationId: string,
    tournamentId: string,
    matchId: string,
    input: unknown,
  ) {
    const changes = input as Partial<MatchInput> & {
      status?: string;
      postponedReason?: string | null;
      cancelledReason?: string | null;
      walkoverTeamId?: string | null;
    };
    await this.auth(userId, organizationId, true);
    const current = await this.requiredMatch(organizationId, tournamentId, matchId);
    if (['LIVE', 'COMPLETED', 'FINAL'].includes(current.status))
      throw new ConflictException({
        code: 'MATCH_LOCKED',
        message: 'Started matches cannot be rescheduled.',
      });
    if (changes.homeTeamId || changes.awayTeamId) {
      const home =
        changes.homeTeamId ?? current.participants.find((item) => item.side === 'HOME')?.teamId;
      const away =
        changes.awayTeamId ?? current.participants.find((item) => item.side === 'AWAY')?.teamId;
      if (!home || !away || home === away)
        throw new BadInput('A match requires two different teams.');
      await this.teams(organizationId, [home, away]);
    }
    if (changes.scheduledAt || changes.venueId)
      await this.ensureConflicts(
        organizationId,
        tournamentId,
        changes.scheduledAt ?? current.scheduledAt,
        changes.venueId ?? current.venueId,
        [
          changes.homeTeamId ?? current.participants[0]?.teamId ?? '',
          changes.awayTeamId ?? current.participants[1]?.teamId ?? '',
        ],
        matchId,
      );
    const match = await this.database.$transaction(async (tx) => {
      const updated = await tx.match.update({
        where: { id: matchId },
        data: {
          ...(changes.code !== undefined ? { code: changes.code } : {}),
          ...(changes.name !== undefined ? { name: changes.name } : {}),
          ...(changes.roundLabel !== undefined ? { roundLabel: changes.roundLabel } : {}),
          ...(changes.scheduledAt !== undefined ? { scheduledAt: changes.scheduledAt } : {}),
          ...(changes.venueId !== undefined ? { venueId: changes.venueId } : {}),
          ...(changes.visibility !== undefined ? { visibility: changes.visibility } : {}),
          ...(changes.status !== undefined ? { status: changes.status as never } : {}),
          ...(changes.postponedReason !== undefined
            ? { postponedReason: changes.postponedReason }
            : {}),
          ...(changes.cancelledReason !== undefined
            ? { cancelledReason: changes.cancelledReason }
            : {}),
          ...(changes.walkoverTeamId !== undefined
            ? { walkoverTeamId: changes.walkoverTeamId }
            : {}),
          isManuallyEdited: true,
        },
      });
      if (changes.homeTeamId || changes.awayTeamId) {
        const home =
          changes.homeTeamId ?? current.participants.find((item) => item.side === 'HOME')?.teamId;
        const away =
          changes.awayTeamId ?? current.participants.find((item) => item.side === 'AWAY')?.teamId;
        if (!home || !away) throw new BadInput('A match requires two different teams.');
        await tx.matchParticipant.updateMany({
          where: { matchId, side: 'HOME' },
          data: { teamId: home },
        });
        await tx.matchParticipant.updateMany({
          where: { matchId, side: 'AWAY' },
          data: { teamId: away },
        });
      }
      return updated;
    });
    await this.audit(organizationId, userId, 'match.updated', matchId, changes);
    return match;
  }

  async generate(
    userId: string,
    organizationId: string,
    tournamentId: string,
    input: GenerateInput,
  ) {
    await this.auth(userId, organizationId, true);
    const tournament = await this.tournament(organizationId, tournamentId);
    await this.teams(organizationId, input.teamIds);
    const existing = await this.database.match.findMany({
      where: { organizationId, tournamentId, deletedAt: null },
      include: { participants: true },
    });
    if (existing.length && !input.confirmRegeneration)
      throw new ConflictException({
        code: 'REGENERATION_CONFIRMATION_REQUIRED',
        message: 'Confirm regeneration before replacing generated fixtures.',
      });
    const options = {
      intervalMinutes: input.intervalMinutes,
      venueIds: input.venueIds,
      ...(input.startAt ? { startAt: input.startAt.toISOString() } : {}),
    };
    const fixtures =
      input.format === 'SINGLE_MATCH'
        ? singleMatch(input.teamIds, options)
        : input.format === 'DOUBLE_ROUND_ROBIN'
          ? doubleRoundRobin(input.teamIds, options)
          : input.format === 'SINGLE_ROUND_ROBIN'
            ? roundRobin(input.teamIds, false, options)
            : input.format === 'SINGLE_ELIMINATION'
              ? knockout(input.teamIds, options)
              : roundRobin(input.teamIds, false, options);
    const runId = randomUUID();
    await this.database.$transaction(async (tx) => {
      if (existing.length && input.confirmRegeneration) {
        const generatedIds = existing
          .filter((match) => !match.isManuallyEdited)
          .map((match) => match.id);
        await tx.matchDependency.deleteMany({
          where: {
            organizationId,
            tournamentId,
            OR: [{ predecessorId: { in: generatedIds } }, { successorId: { in: generatedIds } }],
          },
        });
        await tx.matchParticipant.deleteMany({ where: { matchId: { in: generatedIds } } });
        await tx.match.updateMany({
          where: { id: { in: generatedIds } },
          data: { deletedAt: new Date() },
        });
      }
      const ids = new Map<string, string>();
      for (const fixture of fixtures) {
        const created = await tx.match.create({
          data: {
            organizationId,
            tournamentId,
            sportId: tournament.sportId,
            code: fixture.code,
            roundLabel: fixture.roundLabel,
            scheduledAt: fixture.scheduledAt ? new Date(fixture.scheduledAt) : null,
            venueId: fixture.venueId ?? null,
            generatedRunId: runId,
            participants: {
              create: [
                {
                  organizationId,
                  teamId: fixture.homeTeamId ?? null,
                  slotLabel: fixture.dependencies?.[0] ?? null,
                  side: 'HOME',
                  displayOrder: 0,
                },
                {
                  organizationId,
                  teamId: fixture.awayTeamId ?? null,
                  slotLabel: fixture.dependencies?.[1] ?? null,
                  side: 'AWAY',
                  displayOrder: 1,
                },
              ],
            },
          },
        });
        ids.set(fixture.code, created.id);
      }
      for (const fixture of fixtures)
        for (const dependency of fixture.dependencies ?? []) {
          const predecessorCode = dependency.split(':')[1];
          const predecessorId = predecessorCode ? ids.get(predecessorCode) : undefined;
          const successorId = ids.get(fixture.code);
          if (predecessorId && successorId)
            await tx.matchDependency.create({
              data: {
                organizationId,
                tournamentId,
                predecessorId,
                successorId,
                type: 'WINNER',
                slotLabel: dependency,
              },
            });
        }
      await tx.tournamentSetting.upsert({
        where: { tournamentId },
        create: {
          organizationId,
          tournamentId,
          fixtureFormat: input.format,
          fixtureConfig: { teamIds: input.teamIds },
        },
        update: { fixtureFormat: input.format, fixtureConfig: { teamIds: input.teamIds } },
      });
    });
    const saved = await this.database.match.findMany({
      where: { organizationId, tournamentId, generatedRunId: runId },
      include: { participants: true },
      orderBy: { code: 'asc' },
    });
    return {
      runId,
      format: input.format,
      matches: saved,
      conflicts: detectConflicts(
        saved.map((match) => ({
          code: match.code,
          roundLabel: match.roundLabel ?? '',
          scheduledAt: match.scheduledAt?.toISOString(),
          venueId: match.venueId ?? undefined,
          homeTeamId:
            match.participants.find((participant) => participant.side === 'HOME')?.teamId ??
            undefined,
          awayTeamId:
            match.participants.find((participant) => participant.side === 'AWAY')?.teamId ??
            undefined,
        })) as Fixture[],
        0,
      ),
    };
  }

  async assignOfficial(
    userId: string,
    organizationId: string,
    tournamentId: string,
    matchId: string,
    officialId: string,
    type: 'OFFICIAL' | 'SCORER',
  ) {
    await this.auth(userId, organizationId, true);
    await this.requiredMatch(organizationId, tournamentId, matchId);
    const official = await this.database.official.findFirst({
      where: { id: officialId, organizationId, deletedAt: null },
    });
    if (!official) throw this.notFound();
    return this.database.matchAssignment.create({
      data: { organizationId, matchId, officialId, type },
    });
  }

  async publicFixtures(slug: string) {
    const tournament = await this.database.tournament.findFirst({
      where: {
        slug,
        deletedAt: null,
        visibility: { in: ['PUBLIC', 'UNLISTED'] },
        status: { in: ['REGISTRATION', 'SCHEDULED', 'ACTIVE', 'COMPLETED'] },
      },
      select: { id: true, name: true, slug: true },
    });
    if (!tournament) throw this.notFound();
    return this.database.match.findMany({
      where: {
        tournamentId: tournament.id,
        deletedAt: null,
        visibility: { in: ['PUBLIC', 'UNLISTED'] },
      },
      select: {
        id: true,
        code: true,
        name: true,
        roundLabel: true,
        scheduledAt: true,
        status: true,
        venue: { select: { name: true, city: true } },
        participants: {
          where: { deletedAt: null },
          select: {
            side: true,
            slotLabel: true,
            team: { select: { name: true, shortName: true } },
          },
          orderBy: { displayOrder: 'asc' },
        },
      },
      orderBy: [{ scheduledAt: 'asc' }, { code: 'asc' }],
    });
  }

  private async requiredMatch(organizationId: string, tournamentId: string, matchId: string) {
    const match = await this.database.match.findFirst({
      where: { id: matchId, organizationId, tournamentId, deletedAt: null },
      include: { participants: true },
    });
    if (!match) throw this.notFound();
    return match;
  }
  private async ensureConflicts(
    organizationId: string,
    tournamentId: string,
    scheduledAt: Date | null | undefined,
    venueId: string | null | undefined,
    teamIds: string[],
    excludeId?: string,
  ) {
    if (!scheduledAt) return;
    const nearby = await this.database.match.findMany({
      where: {
        organizationId,
        tournamentId,
        deletedAt: null,
        ...(excludeId ? { id: { not: excludeId } } : {}),
        scheduledAt: { not: null },
      },
      include: { participants: true },
    });
    const conflicts = detectConflicts(
      [
        {
          code: 'incoming',
          roundLabel: '',
          scheduledAt: scheduledAt.toISOString(),
          venueId: venueId ?? undefined,
          homeTeamId: teamIds[0],
          awayTeamId: teamIds[1],
        },
        ...nearby.map((match) => ({
          code: match.code,
          roundLabel: match.roundLabel ?? '',
          scheduledAt: match.scheduledAt?.toISOString(),
          venueId: match.venueId ?? undefined,
          homeTeamId: match.participants.find((item) => item.side === 'HOME')?.teamId ?? undefined,
          awayTeamId: match.participants.find((item) => item.side === 'AWAY')?.teamId ?? undefined,
        })),
      ] as Fixture[],
      0,
    ).filter((conflict) => conflict.fixtureCodes.includes('incoming'));
    if (conflicts.length)
      throw new ConflictException({
        code: 'FIXTURE_CONFLICT',
        message: conflicts.map((conflict) => conflict.message).join(' '),
      });
  }
  private unique(error: unknown, code: string): never {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002')
      throw new ConflictException({ code, message: 'A match with that code already exists.' });
    throw error;
  }
  private async audit(
    organizationId: string,
    actorUserId: string,
    action: string,
    entityId: string,
    after: unknown,
  ) {
    await this.database.auditLog.create({
      data: {
        organizationId,
        actorUserId,
        actorType: 'USER',
        action,
        entityType: 'MATCH',
        entityId,
        after: after as Prisma.InputJsonValue,
      },
    });
  }
}

class BadInput extends ConflictException {
  constructor(message: string) {
    super({ code: 'FIXTURE_INVALID', message });
  }
}
