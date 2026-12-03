import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  featureDecision,
  matchStartDecision,
  remainingMatches,
  type EntitlementKey,
  type EntitlementState,
  type EntitlementValues,
} from '@playsync/billing-engine';
import { Prisma } from '@playsync/database';
import { DatabaseService } from '../database/database.service.js';

type Client = DatabaseService | Prisma.TransactionClient;

/**
 * Packages are only enforced once paid plans launch. Until BILLING_ENFORCED=true, every
 * tournament gets every feature with no limits; match starts are still written to the
 * usage ledger so the history is there when pricing goes live.
 */
export function billingEnforced() {
  return process.env.BILLING_ENFORCED?.trim().toLowerCase() === 'true';
}

@Injectable()
export class FeatureGuardService {
  constructor(private readonly database: DatabaseService) {}

  async summary(tournamentId: string, client: Client = this.database) {
    const entitlement = await this.record(tournamentId, client);
    const usedMatches = await client.entitlementUsageLedger.count({
      where: { tournamentId, type: 'MATCH_STARTED', matchDelta: { gt: 0 } },
    });
    const state = this.state(entitlement, usedMatches);
    return {
      ...entitlement,
      usedMatches,
      remainingMatches: remainingMatches(state),
      expired:
        billingEnforced() &&
        (new Date() >= entitlement.expiresAt || entitlement.status === 'EXPIRED'),
      freeMode: !billingEnforced(),
    };
  }

  async assertFeature(
    tournamentId: string,
    key: EntitlementKey,
    options: { allowLiveMatchToFinish?: boolean } = {},
  ) {
    const feature = await this.database.entitlementFeature.findUnique({
      where: { key },
      select: { enabled: true },
    });
    if (!feature?.enabled)
      throw new ForbiddenException({
        code: 'FEATURE_DISABLED',
        message: 'This feature is disabled by the platform administrator.',
        feature: key,
      });
    const entitlement = await this.summary(tournamentId);
    if (!billingEnforced()) return entitlement;
    const decision = featureDecision(
      this.state(entitlement, entitlement.usedMatches),
      key,
      new Date(),
      options.allowLiveMatchToFinish,
    );
    if (!decision.allowed)
      throw new ForbiddenException({
        code: decision.code,
        message: decision.message,
        feature: key,
      });
    return entitlement;
  }

  async assertCapacity(
    tournamentId: string,
    key: 'max_teams' | 'max_members' | 'max_active_scorers',
    currentCount: number,
  ) {
    const entitlement = await this.summary(tournamentId);
    if (!billingEnforced()) return entitlement;
    if (entitlement.expired)
      throw new ForbiddenException({
        code: 'ENTITLEMENT_EXPIRED',
        message: 'The tournament entitlement has expired.',
      });
    const value = (entitlement.entitlements as Record<string, unknown>)[key];
    if (typeof value === 'number' && currentCount >= value)
      throw new ConflictException({
        code: 'ENTITLEMENT_CAPACITY_REACHED',
        message: `${key} limit has been reached.`,
        feature: key,
        limit: value,
      });
    return entitlement;
  }

  async consumeMatchStart(
    tx: Prisma.TransactionClient,
    input: {
      organizationId: string;
      tournamentId: string;
      matchId: string;
      actorUserId: string;
      idempotencyKey: string;
      now: Date;
    },
  ) {
    await tx.$executeRaw(
      Prisma.sql`SELECT pg_advisory_xact_lock(hashtextextended(${input.tournamentId}, 0))`,
    );
    const entitlement = await this.record(input.tournamentId, tx);
    const existing = await tx.entitlementUsageLedger.findFirst({
      where: { tournamentId: input.tournamentId, matchId: input.matchId, type: 'MATCH_STARTED' },
    });
    const [usedMatches, concurrentLiveMatches] = await Promise.all([
      tx.entitlementUsageLedger.count({
        where: { tournamentId: input.tournamentId, type: 'MATCH_STARTED', matchDelta: { gt: 0 } },
      }),
      tx.match.count({
        where: {
          tournamentId: input.tournamentId,
          status: { in: ['LIVE', 'PAUSED'] },
          id: { not: input.matchId },
          deletedAt: null,
        },
      }),
    ]);
    const decision = matchStartDecision(
      this.state(entitlement, usedMatches),
      input.now,
      concurrentLiveMatches,
      Boolean(existing),
    );
    if (!decision.allowed && billingEnforced())
      throw new ConflictException({ code: decision.code, message: decision.message });
    if (existing) return existing;
    return tx.entitlementUsageLedger.create({
      data: {
        organizationId: input.organizationId,
        tournamentId: input.tournamentId,
        entitlementId: entitlement.id,
        matchId: input.matchId,
        actorUserId: input.actorUserId,
        type: 'MATCH_STARTED',
        featureKey: 'max_matches',
        matchDelta: 1,
        usedMatchesAfter: usedMatches + 1,
        idempotencyKey: `match-start:${input.matchId}`,
        reason: 'First authoritative match start',
        metadata: { commandId: input.idempotencyKey },
      },
    });
  }

  private async record(tournamentId: string, client: Client) {
    const entitlement = await client.tournamentEntitlement.findFirst({
      where: { tournamentId, status: { in: ['ACTIVE', 'EXPIRED'] } },
      include: { plan: true },
      orderBy: { createdAt: 'desc' },
    });
    if (!entitlement)
      throw new NotFoundException({
        code: 'ENTITLEMENT_NOT_FOUND',
        message: 'This tournament has no package history.',
      });
    return entitlement;
  }

  private state(
    entitlement: {
      status: 'ACTIVE' | 'EXPIRED' | 'SUPERSEDED' | 'REVOKED';
      startsAt: Date;
      expiresAt: Date;
      maxMatches: number | null;
      entitlements: unknown;
    },
    usedMatches: number,
  ): EntitlementState {
    return {
      status: entitlement.status,
      startsAt: entitlement.startsAt,
      expiresAt: entitlement.expiresAt,
      maxMatches: entitlement.maxMatches,
      usedMatches,
      values: entitlement.entitlements as EntitlementValues,
    };
  }
}
