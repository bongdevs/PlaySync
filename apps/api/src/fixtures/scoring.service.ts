import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@playsync/database';
import { project, rebuild } from '@playsync/cricket-engine';
import { DatabaseService } from '../database/database.service.js';
import { OrganizationService } from '../organizations/organization.service.js';

type Input = {
  commandId: string;
  expectedVersion: number;
  eventType: string;
  payload: Record<string, unknown>;
  occurredAt?: Date | undefined;
};

@Injectable()
export class ScoringService {
  constructor(
    private readonly database: DatabaseService,
    private readonly organizations: OrganizationService,
  ) {}
  private async match(
    userId: string,
    organizationId: string,
    tournamentId: string,
    matchId: string,
  ) {
    await this.organizations.assertPermissions(userId, organizationId, ['fixtures.manage']);
    const match = await this.database.match.findFirst({
      where: { id: matchId, organizationId, tournamentId, deletedAt: null },
      select: { id: true, sportId: true },
    });
    if (!match)
      throw new NotFoundException({ code: 'MATCH_NOT_FOUND', message: 'Match not found.' });
    return match;
  }
  async events(userId: string, organizationId: string, tournamentId: string, matchId: string) {
    await this.match(userId, organizationId, tournamentId, matchId);
    return this.database.matchEvent.findMany({
      where: { organizationId, tournamentId, matchId },
      orderBy: { sequence: 'asc' },
    });
  }
  async append(
    userId: string,
    organizationId: string,
    tournamentId: string,
    matchId: string,
    input: Input,
  ) {
    const match = await this.match(userId, organizationId, tournamentId, matchId);
    try {
      return await this.database.$transaction(async (tx) => {
        const existing = await tx.matchEvent.findFirst({
          where: { matchId, commandId: input.commandId },
        });
        if (existing) return existing;
        const latest = await tx.matchEvent.findFirst({
          where: { matchId },
          orderBy: { sequence: 'desc' },
          select: { sequence: true },
        });
        const currentVersion = latest?.sequence ?? 0;
        if (currentVersion !== input.expectedVersion)
          throw new ConflictException({
            code: 'MATCH_VERSION_CONFLICT',
            message: 'The match changed on the server.',
          });
        const created = await tx.matchEvent.create({
          data: {
            organizationId,
            tournamentId,
            matchId,
            sportId: match.sportId,
            sequence: currentVersion + 1,
            commandId: input.commandId,
            eventType: input.eventType,
            eventVersion: 1,
            sportCode: 'cricket',
            actorType: 'USER',
            actorUserId: userId,
            payload: input.payload as Prisma.InputJsonValue,
            occurredAt: input.occurredAt ?? new Date(),
            idempotencyKey: input.commandId,
          },
        });
        await tx.matchSnapshot.create({
          data: {
            organizationId,
            tournamentId,
            matchId,
            sequence: currentVersion + 1,
            matchVersion: currentVersion + 1,
            sportCode: 'cricket',
            state: { lastEvent: created.payload, eventType: created.eventType },
          },
        });
        await tx.outboxEvent.create({
          data: {
            organizationId,
            matchEventId: created.id,
            aggregateType: 'MATCH',
            aggregateId: matchId,
            eventType: 'match.event.accepted',
            eventVersion: 1,
            payload: {
              sequence: created.sequence,
              eventType: created.eventType,
              payload: created.payload,
            },
          },
        });
        return created;
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002')
        return this.database.matchEvent.findFirst({
          where: { matchId, commandId: input.commandId },
        });
      throw error;
    }
  }

  async snapshot(userId: string, organizationId: string, tournamentId: string, matchId: string) {
    await this.match(userId, organizationId, tournamentId, matchId);
    const snapshot = await this.database.matchSnapshot.findFirst({
      where: { organizationId, tournamentId, matchId },
      orderBy: { sequence: 'desc' },
    });
    const events = await this.database.matchEvent.findMany({
      where: { organizationId, tournamentId, matchId },
      orderBy: { sequence: 'asc' },
    });
    return snapshot
      ? {
          ...snapshot,
          state: project(
            rebuild(
              events.map((event) => ({
                sequence: event.sequence,
                id: event.id,
                commandId: event.commandId,
                type: event.eventType as never,
                version: event.eventVersion,
                payload: event.payload as Record<string, unknown>,
                occurredAt: event.occurredAt.toISOString(),
              })),
              { overs: 20 },
            ),
          ),
        }
      : null;
  }

  async publicSnapshot(slug: string, matchId: string) {
    const match = await this.database.match.findFirst({
      where: {
        id: matchId,
        deletedAt: null,
        visibility: { in: ['PUBLIC', 'UNLISTED'] },
        tournament: {
          slug,
          deletedAt: null,
          visibility: { in: ['PUBLIC', 'UNLISTED'] },
          status: { in: ['REGISTRATION', 'SCHEDULED', 'ACTIVE', 'COMPLETED'] },
        },
      },
      select: {
        id: true,
        code: true,
        status: true,
        tournament: { select: { name: true, slug: true } },
      },
    });
    if (!match)
      throw new NotFoundException({ code: 'MATCH_NOT_FOUND', message: 'Match not found.' });
    const snapshot = await this.database.matchSnapshot.findFirst({
      where: { matchId },
      orderBy: { sequence: 'desc' },
    });
    const events = await this.database.matchEvent.findMany({
      where: { matchId },
      orderBy: { sequence: 'asc' },
    });
    const state = project(
      rebuild(
        events.map((event) => ({
          sequence: event.sequence,
          id: event.id,
          commandId: event.commandId,
          type: event.eventType as never,
          version: event.eventVersion,
          payload: event.payload as Record<string, unknown>,
          occurredAt: event.occurredAt.toISOString(),
        })),
        { overs: 20 },
      ),
    );
    return { match, snapshot: snapshot ? { ...snapshot, state } : { sequence: 0, state } };
  }
}
