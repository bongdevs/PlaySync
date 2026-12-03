import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@playsync/database';
import {
  commentary as cricketCommentary,
  project as projectCricket,
  rebuild as rebuildCricket,
  type CricketEvent,
  type MatchSettings as CricketSettings,
} from '@playsync/cricket-engine';
import {
  project as projectFootball,
  rebuild as rebuildFootball,
  type FootballEvent,
  type FootballSettings,
} from '@playsync/football-engine';
import { DatabaseService } from '../database/database.service.js';
import { OrganizationService } from '../organizations/organization.service.js';
import { FeatureGuardService } from '../entitlements/feature-guard.service.js';
import {
  cricketSettingsFromRules,
  toCricketEvents,
  type StoredMatchEvent,
} from '../common/cricket-rules.js';

type Input = {
  commandId: string;
  expectedVersion: number;
  eventType: string;
  payload: Record<string, unknown>;
  occurredAt?: Date | undefined;
};

@Injectable()
export class ScoringService {
  private readonly publicSnapshotCache = new Map<
    string,
    { expiresAt: number; value: Promise<unknown> }
  >();
  constructor(
    private readonly database: DatabaseService,
    private readonly organizations: OrganizationService,
    private readonly entitlements: FeatureGuardService,
  ) {}
  private async match(
    userId: string,
    organizationId: string,
    tournamentId: string,
    matchId: string,
  ) {
    await this.organizations.assertCanScoreMatch(userId, organizationId, tournamentId, matchId);
    const match = await this.database.match.findFirst({
      where: { id: matchId, organizationId, tournamentId, deletedAt: null },
      select: {
        id: true,
        code: true,
        name: true,
        sportId: true,
        status: true,
        sport: { select: { code: true } },
        tournament: { select: { slug: true, setting: { select: { rules: true } } } },
        participants: {
          where: { deletedAt: null },
          select: { side: true, teamId: true },
        },
      },
    });
    if (!match)
      throw new NotFoundException({ code: 'MATCH_NOT_FOUND', message: 'Match not found.' });
    return match;
  }

  private footballSettings(rules: unknown): FootballSettings {
    if (!rules || typeof rules !== 'object') return {};
    const football = (rules as Record<string, unknown>).football;
    return football && typeof football === 'object' ? (football as FootballSettings) : {};
  }

  private cricketSettings(rules: unknown): CricketSettings {
    return cricketSettingsFromRules(rules);
  }

  private cricketEvents(events: StoredMatchEvent[]): CricketEvent[] {
    return toCricketEvents(events);
  }

  private projectEvents(
    sportCode: string,
    events: Array<{
      sequence: number;
      id: string;
      commandId: string;
      eventType: string;
      eventVersion: number;
      payload: unknown;
      occurredAt: Date;
    }>,
    rules: unknown,
  ) {
    if (sportCode === 'football') {
      const state = rebuildFootball(
        events.map(
          (event) =>
            ({
              sequence: event.sequence,
              id: event.id,
              commandId: event.commandId,
              type: event.eventType,
              version: event.eventVersion,
              payload: event.payload as Record<string, unknown>,
              occurredAt: event.occurredAt.toISOString(),
            }) as FootballEvent,
        ),
        this.footballSettings(rules),
      );
      return projectFootball(state);
    }
    return projectCricket(rebuildCricket(this.cricketEvents(events), this.cricketSettings(rules)));
  }
  /** Matches the user can score right now, across every organization they belong to. */
  async scorableMatches(userId: string) {
    const scopes = await this.organizations.scoringScopes(userId);
    if (!scopes.length) return { items: [] };
    const assignedTo = (memberId: string) => ({
      OR: [
        {
          assignments: {
            some: { organizationMemberId: memberId, type: 'SCORER' as const, deletedAt: null },
          },
        },
        {
          tournament: {
            assignments: {
              some: { organizationMemberId: memberId, type: 'SCORER' as const, deletedAt: null },
            },
          },
        },
      ],
    });
    const matches = await this.database.match.findMany({
      where: {
        deletedAt: null,
        status: { in: ['SCHEDULED', 'READY', 'LIVE', 'PAUSED'] },
        tournament: { deletedAt: null, status: { notIn: ['ARCHIVED', 'COMPLETED'] } },
        OR: scopes.map((scope) =>
          scope.scope === 'all'
            ? { organizationId: scope.organizationId }
            : { organizationId: scope.organizationId, ...assignedTo(scope.memberId) },
        ),
      },
      orderBy: [{ scheduledAt: { sort: 'asc', nulls: 'last' } }, { code: 'asc' }],
      take: 100,
      select: {
        id: true,
        code: true,
        name: true,
        roundLabel: true,
        status: true,
        scheduledAt: true,
        organization: { select: { id: true, name: true } },
        tournament: { select: { id: true, name: true } },
        sport: { select: { code: true } },
        participants: {
          where: { deletedAt: null },
          orderBy: { displayOrder: 'asc' },
          select: { side: true, slotLabel: true, team: { select: { name: true } } },
        },
      },
    });
    const live = (status: string) => (status === 'LIVE' || status === 'PAUSED' ? 0 : 1);
    return {
      items: matches
        .sort((a, b) => live(a.status) - live(b.status))
        .map((match) => ({
          id: match.id,
          code: match.code,
          name: match.name,
          roundLabel: match.roundLabel,
          status: match.status,
          scheduledAt: match.scheduledAt?.toISOString() ?? null,
          sport: match.sport.code === 'football' ? 'football' : 'cricket',
          organization: match.organization,
          tournament: match.tournament,
          teams: match.participants.map(
            (participant, index) =>
              participant.team?.name ?? participant.slotLabel ?? `Team ${index + 1}`,
          ),
        })),
    };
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
    if (match.status === 'FINAL')
      throw new ConflictException({
        code: 'MATCH_RESULT_FINAL',
        message: 'A confirmed match result must be reopened before scoring can change.',
      });
    if (input.eventType === 'SET_PLAYER_OF_MATCH' && input.payload.player) {
      const player = input.payload.player;
      const rostered =
        typeof player === 'string'
          ? await this.database.teamRoster.count({
              where: {
                tournamentId,
                playerId: player,
                deletedAt: null,
                teamId: {
                  in: match.participants.flatMap((entry) => (entry.teamId ? [entry.teamId] : [])),
                },
              },
            })
          : 0;
      if (!rostered)
        throw new ConflictException({
          code: 'PLAYER_OF_MATCH_INVALID',
          message: 'Player of the match must play for one of the two teams.',
        });
    }
    if (match.sport.code === 'football' && input.eventType === 'CONFIRM_LINEUP') {
      const side = input.payload.side;
      const participant = match.participants.find((entry) => entry.side === side);
      const stringArray = (value: unknown) =>
        Array.isArray(value)
          ? (value as unknown[]).filter((entry): entry is string => typeof entry === 'string')
          : [];
      const submitted = [
        ...stringArray(input.payload.starters),
        ...stringArray(input.payload.substitutes),
      ];
      if (!participant?.teamId)
        throw new ConflictException({
          code: 'FOOTBALL_TEAM_UNAVAILABLE',
          message: 'The selected side does not have a team.',
        });
      const rostered = await this.database.teamRoster.count({
        where: {
          tournamentId,
          teamId: participant.teamId,
          playerId: { in: submitted },
          status: 'ACTIVE',
          deletedAt: null,
        },
      });
      if (rostered !== submitted.length)
        throw new ConflictException({
          code: 'FOOTBALL_LINEUP_INVALID',
          message: 'Every submitted player must be on the active tournament roster for that team.',
        });
    }
    try {
      const createdEvent = await this.database.$transaction(async (tx) => {
        const existing = await tx.matchEvent.findFirst({
          where: { matchId, commandId: input.commandId },
        });
        if (existing) return existing;
        const history = await tx.matchEvent.findMany({
          where: { matchId },
          orderBy: { sequence: 'desc' },
        });
        history.reverse();
        const currentVersion = history.at(-1)?.sequence ?? 0;
        if (currentVersion !== input.expectedVersion)
          throw new ConflictException({
            code: 'MATCH_VERSION_CONFLICT',
            message: 'The match changed on the server.',
          });
        if (input.eventType === 'START_MATCH')
          await this.entitlements.consumeMatchStart(tx, {
            organizationId,
            tournamentId,
            matchId,
            actorUserId: userId,
            idempotencyKey: input.commandId,
            now: new Date(),
          });
        if (match.sport.code === 'football') {
          try {
            this.projectEvents(
              'football',
              [
                ...history,
                {
                  sequence: currentVersion + 1,
                  id: input.commandId,
                  commandId: input.commandId,
                  eventType: input.eventType,
                  eventVersion: 1,
                  payload: input.payload,
                  occurredAt: input.occurredAt ?? new Date(),
                },
              ],
              match.tournament.setting?.rules,
            );
          } catch (error) {
            throw new ConflictException({
              code: 'FOOTBALL_EVENT_INVALID',
              message:
                error instanceof Error ? error.message : 'That football action is not valid now.',
            });
          }
        }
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
            sportCode: match.sport.code,
            actorType: 'USER',
            actorUserId: userId,
            payload: input.payload as Prisma.InputJsonValue,
            occurredAt: input.occurredAt ?? new Date(),
            idempotencyKey: input.commandId,
          },
        });
        const projectedEvents = [...history, created];
        const projectedState = this.projectEvents(
          match.sport.code,
          projectedEvents,
          match.tournament.setting?.rules,
        );
        await tx.matchSnapshot.create({
          data: {
            organizationId,
            tournamentId,
            matchId,
            sequence: currentVersion + 1,
            matchVersion: currentVersion + 1,
            sportCode: match.sport.code,
            state: projectedState as Prisma.InputJsonValue,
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
        if (match.sport.code === 'football') {
          const footballStatus = (projectedState as { status?: string }).status;
          const status =
            footballStatus === 'COMPLETED'
              ? 'COMPLETED'
              : footballStatus === 'ABANDONED'
                ? 'ABANDONED'
                : footballStatus === 'CREATED'
                  ? 'READY'
                  : 'LIVE';
          await tx.match.update({
            where: { id: matchId },
            data: {
              status,
              ...(input.eventType === 'START_MATCH'
                ? { startedAt: input.occurredAt ?? new Date() }
                : {}),
              endedAt:
                status === 'COMPLETED' || status === 'ABANDONED'
                  ? (input.occurredAt ?? new Date())
                  : null,
            },
          });
        } else {
          if (input.eventType === 'START_MATCH')
            await tx.match.update({
              where: { id: matchId },
              data: { status: 'LIVE', startedAt: input.occurredAt ?? new Date() },
            });
          if (input.eventType === 'ABANDON_MATCH')
            await tx.match.update({
              where: { id: matchId },
              data: { status: 'ABANDONED', endedAt: input.occurredAt ?? new Date() },
            });
          if (input.eventType === 'COMPLETE_MATCH')
            await tx.match.update({
              where: { id: matchId },
              data: { status: 'COMPLETED', endedAt: input.occurredAt ?? new Date() },
            });
        }
        if (input.eventType === 'START_MATCH') {
          // The first ball of the first match starts the tournament if the organizer has not.
          const started = await tx.tournament.updateMany({
            where: {
              id: tournamentId,
              organizationId,
              status: { in: ['REGISTRATION', 'SCHEDULED'] },
            },
            data: { status: 'ACTIVE' },
          });
          if (started.count) {
            await tx.tournamentSetting.updateMany({
              where: { tournamentId },
              data: { registrationOpen: false },
            });
            await tx.auditLog.create({
              data: {
                organizationId,
                actorUserId: userId,
                actorType: 'USER',
                action: 'tournament.status_changed',
                entityType: 'Tournament',
                entityId: tournamentId,
                after: { status: 'ACTIVE', reason: 'first_match_started', matchId },
              },
            });
          }
        }
        if (['START_MATCH', 'COMPLETE_MATCH', 'ABANDON_MATCH'].includes(input.eventType)) {
          const recipients = await tx.organizationMember.findMany({
            where: { organizationId, status: 'ACTIVE', deletedAt: null },
            select: {
              userId: true,
              user: {
                select: {
                  emailNotificationsEnabled: true,
                  inAppNotificationsEnabled: true,
                },
              },
            },
          });
          const action = input.eventType.replaceAll('_', ' ').toLowerCase();
          const title = `Match ${action}`;
          const body = `${match.name ?? match.code} has ${action}.`;
          await tx.notification.createMany({
            data: recipients.flatMap((recipient) => [
              ...(recipient.user.inAppNotificationsEnabled
                ? [
                    {
                      organizationId,
                      userId: recipient.userId,
                      channel: 'IN_APP' as const,
                      type: `match.${input.eventType.toLowerCase()}`,
                      title,
                      body,
                      data: { tournamentId, matchId, sequence: created.sequence },
                    },
                  ]
                : []),
              ...(recipient.user.emailNotificationsEnabled
                ? [
                    {
                      organizationId,
                      userId: recipient.userId,
                      channel: 'EMAIL' as const,
                      type: `match.${input.eventType.toLowerCase()}`,
                      title,
                      body,
                      data: { tournamentId, matchId, sequence: created.sequence },
                    },
                  ]
                : []),
            ]),
          });
        }
        return created;
      });
      this.publicSnapshotCache.delete(`${match.tournament.slug}:${matchId}`);
      return createdEvent;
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
    return snapshot;
  }

  publicSnapshot(slug: string, matchId: string) {
    const key = `${slug}:${matchId}`;
    const cached = this.publicSnapshotCache.get(key);
    if (cached && cached.expiresAt > Date.now()) return cached.value;
    const value = this.buildPublicSnapshot(slug, matchId).catch((error: unknown) => {
      this.publicSnapshotCache.delete(key);
      throw error;
    });
    this.publicSnapshotCache.set(key, { expiresAt: Date.now() + 5000, value });
    return value;
  }

  private async buildPublicSnapshot(slug: string, matchId: string) {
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
        name: true,
        status: true,
        sport: { select: { code: true } },
        cricketResult: { select: { playerOfMatchId: true } },
        participants: {
          where: { deletedAt: null },
          select: {
            side: true,
            teamId: true,
            team: {
              select: {
                id: true,
                name: true,
                shortName: true,
                primaryColor: true,
              },
            },
          },
        },
        tournament: {
          select: { id: true, name: true, slug: true, setting: { select: { rules: true } } },
        },
      },
    });
    if (!match)
      throw new NotFoundException({ code: 'MATCH_NOT_FOUND', message: 'Match not found.' });
    const snapshot = await this.database.matchSnapshot.findFirst({
      where: { matchId },
      orderBy: { sequence: 'desc' },
    });
    const roster = await this.database.teamRoster.findMany({
      where: {
        tournamentId: match.tournament.id,
        teamId: {
          in: match.participants.flatMap((entry) => (entry.teamId ? [entry.teamId] : [])),
        },
        status: 'ACTIVE',
        deletedAt: null,
      },
      select: {
        teamId: true,
        shirtNumber: true,
        jerseyNumber: true,
        isCaptain: true,
        player: { select: { id: true, displayName: true, footballPosition: true } },
      },
    });
    const rules = match.tournament.setting?.rules;
    let state: unknown = snapshot?.state;
    let commentary: ReturnType<typeof cricketCommentary> = [];
    if (match.sport.code === 'cricket') {
      // Re-project from the durable event log so public pages always use the tournament's
      // configured overs and the current projection shape, even for older snapshots.
      const events = await this.database.matchEvent.findMany({
        where: { matchId },
        orderBy: { sequence: 'asc' },
        select: {
          sequence: true,
          id: true,
          commandId: true,
          eventType: true,
          eventVersion: true,
          payload: true,
          occurredAt: true,
        },
      });
      state = this.projectEvents('cricket', events, rules);
      commentary = cricketCommentary(this.cricketEvents(events), this.cricketSettings(rules), 1000);
    } else if (!snapshot) {
      state = this.projectEvents(match.sport.code, [], rules);
    }
    // The organizer's confirmed player of the match wins over the scorer's pick.
    const confirmedPlayerOfMatch = match.cricketResult?.playerOfMatchId;
    if (confirmedPlayerOfMatch && state && typeof state === 'object')
      state = { ...(state as Record<string, unknown>), playerOfMatch: confirmedPlayerOfMatch };
    const { setting: _setting, id: _tournamentId, ...tournament } = match.tournament;
    void _setting;
    void _tournamentId;
    return {
      match: { ...match, tournament },
      roster,
      commentary,
      snapshot: {
        sequence: snapshot?.sequence ?? 0,
        createdAt: snapshot?.createdAt ?? null,
        state,
      },
    };
  }
}
