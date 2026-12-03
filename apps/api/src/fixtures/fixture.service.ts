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
import type { GenerateInput, MatchInput, RescheduleInput } from './fixture.schemas.js';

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
    const [total, items, setting, rosters] = await Promise.all([
      this.database.match.count({ where }),
      this.database.match.findMany({
        where,
        skip: (page - 1) * pageSize,
        take: pageSize,
        orderBy: [{ scheduledAt: 'asc' }, { code: 'asc' }],
        include: {
          sport: { select: { code: true } },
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
          snapshots: { orderBy: { sequence: 'desc' }, take: 1, select: { state: true } },
          cricketResult: {
            include: {
              winnerTeam: { select: { id: true, name: true } },
              playerOfMatch: { select: { id: true, displayName: true } },
            },
          },
        },
      }),
      this.database.tournamentSetting.findUnique({
        where: { tournamentId },
        select: { fixtureConfig: true },
      }),
      this.database.teamRoster.findMany({
        where: { organizationId, tournamentId, status: 'ACTIVE', deletedAt: null },
        select: { playerId: true, player: { select: { displayName: true } } },
      }),
    ]);
    const playerNames = new Map(
      rosters.map((roster) => [roster.playerId, roster.player.displayName]),
    );
    const fixtureConfig = record(setting?.fixtureConfig);
    return {
      items: items.map(({ snapshots, cricketResult, ...match }) => ({
        ...match,
        resultSummary: this.resultSummary(match, snapshots[0]?.state, cricketResult, playerNames),
      })),
      scheduleConfig: {
        startAt: typeof fixtureConfig.startAt === 'string' ? fixtureConfig.startAt : null,
        intervalMinutes:
          typeof fixtureConfig.intervalMinutes === 'number' ? fixtureConfig.intervalMinutes : 120,
        venueIds: Array.isArray(fixtureConfig.venueIds)
          ? fixtureConfig.venueIds.filter((value): value is string => typeof value === 'string')
          : [],
      },
      page,
      pageSize,
      total,
      pageCount: Math.ceil(total / pageSize),
    };
  }

  private resultSummary(
    match: { status: string; participants: Array<{ side: string; team: { name: string } | null }> },
    snapshot: unknown,
    cricketResult: {
      outcome: string;
      winnerTeam: { name: string } | null;
      playerOfMatch: { displayName: string } | null;
    } | null,
    playerNames: Map<string, string>,
  ) {
    const state = record(snapshot);
    const summary = {
      homeScore: null as string | null,
      awayScore: null as string | null,
      winnerName: cricketResult?.winnerTeam?.name ?? null,
      playerOfMatchName: cricketResult?.playerOfMatch?.displayName ?? null,
      outcome: cricketResult?.outcome ?? null,
      scoreDetail: null as string | null,
    };
    const score = record(state.score);
    if (typeof score.HOME === 'number' && typeof score.AWAY === 'number') {
      summary.homeScore = String(score.HOME);
      summary.awayScore = String(score.AWAY);
      const result = record(state.result);
      const winner = result.winner;
      if (winner === 'HOME' || winner === 'AWAY')
        summary.winnerName =
          match.participants.find((participant) => participant.side === winner)?.team?.name ?? null;
      else if (result.draw === true) summary.outcome = 'DRAW';
      summary.playerOfMatchName = this.footballBestPlayer(state, playerNames);
    } else if (typeof state.score === 'number') {
      summary.scoreDetail = `${state.score}/${typeof state.wickets === 'number' ? state.wickets : 0}${
        typeof state.overs === 'string' ? ` (${state.overs} ov)` : ''
      }`;
    }
    return match.status === 'COMPLETED' || match.status === 'FINAL' ? summary : null;
  }

  private footballBestPlayer(state: Record<string, unknown>, playerNames: Map<string, string>) {
    const performance = new Map<
      string,
      { goals: number; assists: number; shootout: number; cards: number }
    >();
    const row = (id: string) => {
      const current = performance.get(id) ?? { goals: 0, assists: 0, shootout: 0, cards: 0 };
      performance.set(id, current);
      return current;
    };
    for (const item of arrayRecords(state.goals)) {
      if (typeof item.playerId === 'string' && item.type !== 'RECORD_OWN_GOAL')
        row(item.playerId).goals++;
      if (typeof item.relatedPlayerId === 'string') row(item.relatedPlayerId).assists++;
    }
    for (const item of arrayRecords(state.cards)) {
      if (typeof item.playerId !== 'string') continue;
      const color = record(item.payload).color;
      row(item.playerId).cards += color === 'RED' ? 3 : 1;
    }
    for (const item of arrayRecords(state.timeline))
      if (
        item.type === 'RECORD_SHOOTOUT_ATTEMPT' &&
        typeof item.playerId === 'string' &&
        record(item.payload).scored === true
      )
        row(item.playerId).shootout++;
    return (
      [...performance.entries()]
        .map(([id, value]) => ({
          id,
          name: playerNames.get(id) ?? 'Unknown player',
          contributions: value.goals + value.assists + value.shootout,
          rating: value.goals * 5 + value.assists * 3 + value.shootout * 2 - value.cards,
        }))
        .filter((player) => player.contributions > 0)
        .sort((left, right) => right.rating - left.rating || left.name.localeCompare(right.name))[0]
        ?.name ?? null
    );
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
      const match = await this.database.$transaction(async (tx) => {
        await this.releaseDeletedCodes(tx, tournamentId, [input.code]);
        return tx.match.create({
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
    // Once scoring has started only visibility may change, so an organizer can still publish a
    // match that went live while private.
    const visibilityOnly = Object.entries(changes).every(
      ([key, value]) => key === 'visibility' || value === undefined,
    );
    if (['LIVE', 'COMPLETED', 'FINAL'].includes(current.status) && !visibilityOnly)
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
      if (changes.code !== undefined)
        await this.releaseDeletedCodes(tx, tournamentId, [changes.code]);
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
    try {
      await this.database.$transaction(async (tx) => {
        await this.releaseDeletedCodes(
          tx,
          tournamentId,
          fixtures.map((fixture) => fixture.code),
        );
        if (existing.length && input.confirmRegeneration) {
          const generated = existing.filter((match) => !match.isManuallyEdited);
          const generatedIds = generated.map((match) => match.id);
          await tx.matchDependency.deleteMany({
            where: {
              organizationId,
              tournamentId,
              OR: [{ predecessorId: { in: generatedIds } }, { successorId: { in: generatedIds } }],
            },
          });
          await tx.matchParticipant.deleteMany({ where: { matchId: { in: generatedIds } } });
          const deletedAt = new Date();
          for (const match of generated)
            await tx.match.update({
              where: { id: match.id },
              data: { code: this.deletedCode(match.code, match.id), deletedAt },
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
            fixtureConfig: this.fixtureConfig(input),
          },
          update: { fixtureFormat: input.format, fixtureConfig: this.fixtureConfig(input) },
        });
      });
    } catch (error) {
      this.unique(error, 'MATCH_CODE_EXISTS');
    }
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

  async reschedule(
    userId: string,
    organizationId: string,
    tournamentId: string,
    input: RescheduleInput,
  ) {
    await this.auth(userId, organizationId, true);
    await this.tournament(organizationId, tournamentId);
    const [matches, setting] = await Promise.all([
      this.database.match.findMany({
        where: { organizationId, tournamentId, deletedAt: null },
        orderBy: [{ scheduledAt: 'asc' }, { code: 'asc' }],
        select: { id: true, status: true },
      }),
      this.database.tournamentSetting.findUnique({
        where: { tournamentId },
        select: { fixtureConfig: true },
      }),
    ]);
    if (matches.some((match) => ['LIVE', 'PAUSED', 'COMPLETED', 'FINAL'].includes(match.status)))
      throw new ConflictException({
        code: 'SCHEDULE_LOCKED',
        message:
          'The full schedule cannot be changed after a match has started. Edit upcoming matches individually.',
      });
    if (input.venueIds.length) {
      const validVenues = await this.database.venue.count({
        where: { organizationId, id: { in: input.venueIds }, deletedAt: null },
      });
      if (validVenues !== new Set(input.venueIds).size)
        throw new BadInput('Every venue in the rotation must belong to the organization.');
    }
    const currentConfig = record(setting?.fixtureConfig);
    await this.database.$transaction(async (tx) => {
      for (const [index, match] of matches.entries())
        await tx.match.update({
          where: { id: match.id },
          data: {
            scheduledAt: new Date(input.startAt.getTime() + index * input.intervalMinutes * 60_000),
            venueId: input.venueIds.length
              ? (input.venueIds[index % input.venueIds.length] ?? null)
              : null,
          },
        });
      await tx.tournamentSetting.upsert({
        where: { tournamentId },
        create: {
          organizationId,
          tournamentId,
          fixtureConfig: { ...currentConfig, ...this.scheduleConfig(input) },
        },
        update: { fixtureConfig: { ...currentConfig, ...this.scheduleConfig(input) } },
      });
    });
    await this.audit(organizationId, userId, 'match.schedule.updated', tournamentId, input);
    return { updated: matches.length };
  }

  private scheduleConfig(input: RescheduleInput) {
    return {
      startAt: input.startAt.toISOString(),
      intervalMinutes: input.intervalMinutes,
      venueIds: input.venueIds,
    };
  }

  private fixtureConfig(input: GenerateInput) {
    return {
      teamIds: input.teamIds,
      startAt: input.startAt?.toISOString() ?? null,
      intervalMinutes: input.intervalMinutes,
      venueIds: input.venueIds,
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
    try {
      return await this.database.matchAssignment.create({
        data: { organizationId, matchId, officialId, type },
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002' &&
        (error.meta?.target as string[])?.includes('matchId')
      ) {
        throw new ConflictException({
          code: 'ASSIGNMENT_EXISTS',
          message: 'This official is already assigned to this match for that role.',
        });
      }
      throw error;
    }
  }

  async setOfficial(
    userId: string,
    organizationId: string,
    tournamentId: string,
    matchId: string,
    officialId: string | null,
    type: 'OFFICIAL' | 'SCORER',
  ) {
    await this.auth(userId, organizationId, true);
    await this.requiredMatch(organizationId, tournamentId, matchId);
    if (officialId) {
      const official = await this.database.official.findFirst({
        where: { id: officialId, organizationId, deletedAt: null },
        select: { id: true },
      });
      if (!official) throw this.notFound();
    }
    const assignment = await this.database.$transaction(async (tx) => {
      await tx.matchAssignment.updateMany({
        where: { matchId, type, deletedAt: null },
        data: { deletedAt: new Date() },
      });
      return officialId
        ? tx.matchAssignment.upsert({
            where: { matchId_officialId_type: { matchId, officialId, type } },
            create: { organizationId, matchId, officialId, type },
            update: { deletedAt: null },
          })
        : null;
    });
    await this.audit(organizationId, userId, 'match.assignment.updated', matchId, {
      officialId,
      type,
    });
    return assignment;
  }

  async delete(userId: string, organizationId: string, tournamentId: string, matchId: string) {
    await this.auth(userId, organizationId, true);
    const current = await this.requiredMatch(organizationId, tournamentId, matchId);
    await this.database.$transaction(async (tx) => {
      await tx.matchAssignment.updateMany({ where: { matchId }, data: { deletedAt: new Date() } });
      await tx.matchParticipant.updateMany({ where: { matchId }, data: { deletedAt: new Date() } });
      await tx.matchDependency.deleteMany({
        where: { OR: [{ predecessorId: matchId }, { successorId: matchId }] },
      });
      await tx.match.update({
        where: { id: matchId },
        data: { code: this.deletedCode(current.code, current.id), deletedAt: new Date() },
      });
    });
    await this.audit(organizationId, userId, 'match.deleted', matchId, { deletedAt: new Date() });
    return { deleted: true };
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
    const matches = await this.database.match.findMany({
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
            team: { select: { id: true, name: true, shortName: true, primaryColor: true } },
          },
          orderBy: { displayOrder: 'asc' },
        },
        snapshots: { orderBy: { sequence: 'desc' }, take: 1, select: { state: true } },
        cricketResult: { select: { playerOfMatch: { select: { displayName: true } } } },
      },
      orderBy: [{ scheduledAt: 'asc' }, { code: 'asc' }],
    });
    return matches.map(({ snapshots, cricketResult, ...match }) => ({
      ...match,
      scoreline: this.publicScoreline(
        match,
        snapshots[0]?.state,
        cricketResult?.playerOfMatch?.displayName ?? null,
      ),
    }));
  }

  /**
   * Everything the public home page shows across tournaments: what is live, what is next,
   * what just finished and which tournaments are running. Only PUBLIC tournaments and
   * matches are listed (unlisted ones stay reachable by link only).
   */
  async publicHome(options: { liveTake?: number } = {}) {
    const now = new Date();
    const tournamentWhere: Prisma.TournamentWhereInput = {
      deletedAt: null,
      visibility: 'PUBLIC',
      status: { in: ['REGISTRATION', 'SCHEDULED', 'ACTIVE', 'COMPLETED'] },
    };
    const matchSelect = {
      id: true,
      code: true,
      name: true,
      roundLabel: true,
      scheduledAt: true,
      startedAt: true,
      endedAt: true,
      status: true,
      venue: { select: { name: true, city: true } },
      tournament: {
        select: { name: true, slug: true, sport: { select: { code: true, name: true } } },
      },
      participants: {
        where: { deletedAt: null },
        select: {
          side: true,
          slotLabel: true,
          team: { select: { id: true, name: true, shortName: true, primaryColor: true } },
        },
        orderBy: { displayOrder: 'asc' as const },
      },
      snapshots: {
        orderBy: { sequence: 'desc' as const },
        take: 1,
        select: { state: true },
      },
    } satisfies Prisma.MatchSelect;
    const publicMatch: Prisma.MatchWhereInput = {
      deletedAt: null,
      visibility: 'PUBLIC',
      tournament: tournamentWhere,
    };
    const [live, upcoming, results, tournaments] = await Promise.all([
      this.database.match.findMany({
        where: { ...publicMatch, status: { in: ['LIVE', 'PAUSED'] } },
        select: matchSelect,
        orderBy: [{ startedAt: 'desc' }],
        take: options.liveTake ?? 12,
      }),
      this.database.match.findMany({
        where: {
          ...publicMatch,
          status: { in: ['SCHEDULED', 'READY'] },
          OR: [
            { scheduledAt: { gte: new Date(now.getTime() - 6 * 3_600_000) } },
            { scheduledAt: null },
          ],
        },
        select: matchSelect,
        orderBy: [{ scheduledAt: { sort: 'asc', nulls: 'last' } }],
        take: 8,
      }),
      this.database.match.findMany({
        where: { ...publicMatch, status: { in: ['COMPLETED', 'FINAL'] } },
        select: matchSelect,
        orderBy: [{ endedAt: { sort: 'desc', nulls: 'last' } }, { updatedAt: 'desc' }],
        take: 8,
      }),
      this.database.tournament.findMany({
        where: tournamentWhere,
        select: {
          id: true,
          name: true,
          slug: true,
          status: true,
          city: true,
          startsAt: true,
          endsAt: true,
          sport: { select: { code: true, name: true } },
          _count: {
            select: {
              teamRegistrations: true,
              matches: { where: { deletedAt: null, visibility: 'PUBLIC' } },
            },
          },
        },
        orderBy: [{ startsAt: { sort: 'desc', nulls: 'last' } }, { createdAt: 'desc' }],
        take: 24,
      }),
    ]);
    const shape = ({ snapshots, ...match }: (typeof live)[number]) => {
      const state = record(snapshots[0]?.state);
      return {
        ...match,
        sport: match.tournament.sport.code.toLowerCase(),
        phase: typeof state.phase === 'string' ? state.phase : null,
        scoreline: this.publicScoreline(match, snapshots[0]?.state, null),
      };
    };
    const liveCount = new Map<string, number>();
    for (const match of live)
      liveCount.set(match.tournament.slug, (liveCount.get(match.tournament.slug) ?? 0) + 1);
    // Running tournaments first, then those about to start, then finished ones.
    const rank: Record<string, number> = { ACTIVE: 0, SCHEDULED: 1, REGISTRATION: 2, COMPLETED: 3 };
    return {
      generatedAt: now.toISOString(),
      live: live.map(shape),
      upcoming: upcoming.map(shape),
      results: results.map(shape),
      tournaments: tournaments
        .map(({ _count, sport, ...tournament }) => ({
          ...tournament,
          sport: sport.code.toLowerCase(),
          sportName: sport.name,
          teams: _count.teamRegistrations,
          matches: _count.matches,
          liveMatches: liveCount.get(tournament.slug) ?? 0,
        }))
        .sort(
          (a, b) => b.liveMatches - a.liveMatches || (rank[a.status] ?? 9) - (rank[b.status] ?? 9),
        ),
    };
  }

  /** Compact per-side scores and a one-line result for public match cards. */
  private publicScoreline(
    match: {
      status: string;
      participants: Array<{
        side: string;
        slotLabel: string | null;
        team: { name: string; shortName: string | null } | null;
      }>;
    },
    snapshot: unknown,
    playerOfMatch: string | null,
  ) {
    if (!['LIVE', 'PAUSED', 'COMPLETED', 'FINAL'].includes(match.status)) return null;
    const state = record(snapshot);
    const nameOf = (side: 'HOME' | 'AWAY') => {
      const entry = match.participants.find((participant) => participant.side === side);
      return entry?.team?.shortName || entry?.team?.name || entry?.slotLabel || side;
    };
    const scoreline = {
      home: null as string | null,
      away: null as string | null,
      homeDetail: null as string | null,
      awayDetail: null as string | null,
      winner: null as 'HOME' | 'AWAY' | null,
      batting: null as 'HOME' | 'AWAY' | null,
      note: null as string | null,
      playerOfMatch,
    };
    const result = record(state.result);
    const football = record(state.score);
    if (typeof football.HOME === 'number' && typeof football.AWAY === 'number') {
      scoreline.home = String(football.HOME);
      scoreline.away = String(football.AWAY);
      if (result.winner === 'HOME' || result.winner === 'AWAY') {
        scoreline.winner = result.winner;
        scoreline.note = `${nameOf(result.winner)} won`;
      } else if (result.draw === true) scoreline.note = 'Match drawn';
      return scoreline;
    }
    const innings = Array.isArray(state.innings) ? state.innings.map(record) : [];
    for (const [index, entry] of innings.entries()) {
      const side = entry.batting === 'B' ? 'AWAY' : 'HOME';
      const runs = typeof entry.score === 'number' ? entry.score : 0;
      const wickets = typeof entry.wickets === 'number' ? entry.wickets : 0;
      const overs = typeof entry.overs === 'string' ? entry.overs : null;
      if (side === 'HOME') {
        scoreline.home = `${runs}/${wickets}`;
        scoreline.homeDetail = overs ? `${overs} ov` : null;
      } else {
        scoreline.away = `${runs}/${wickets}`;
        scoreline.awayDetail = overs ? `${overs} ov` : null;
      }
      if (index === innings.length - 1 && entry.ended !== true) scoreline.batting = side;
    }
    if (result.winner === 'A' || result.winner === 'B') {
      scoreline.winner = result.winner === 'B' ? 'AWAY' : 'HOME';
      scoreline.note = `${nameOf(scoreline.winner)} won${
        typeof result.margin === 'string' && result.margin ? ` by ${result.margin}` : ''
      }`;
    } else if (result.tie === true) scoreline.note = 'Match tied';
    else if (result.noResult === true) scoreline.note = 'No result';
    else if (innings.length === 2 && typeof state.target === 'number' && scoreline.batting) {
      const chasing = innings[1];
      const need = state.target - (typeof chasing?.score === 'number' ? chasing.score : 0);
      scoreline.note = `${nameOf(scoreline.batting)} need ${Math.max(0, need)} to win`;
    } else if (innings.length === 1 && innings[0]?.ended === true) scoreline.note = 'Innings break';
    return scoreline;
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
  private deletedCode(code: string, id: string) {
    return `${code}~deleted~${id}`;
  }
  private async releaseDeletedCodes(
    tx: Prisma.TransactionClient,
    tournamentId: string,
    codes: string[],
  ) {
    if (!codes.length) return;
    const deleted = await tx.match.findMany({
      where: { tournamentId, code: { in: codes }, deletedAt: { not: null } },
      select: { id: true, code: true },
    });
    for (const match of deleted)
      await tx.match.update({
        where: { id: match.id },
        data: { code: this.deletedCode(match.code, match.id) },
      });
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

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function arrayRecords(value: unknown): Array<Record<string, unknown>> {
  return Array.isArray(value) ? value.map(record) : [];
}
