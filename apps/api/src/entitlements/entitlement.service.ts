import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { addValidityDays, upgradePreview, type EntitlementValues } from '@playsync/billing-engine';
import { Prisma } from '@playsync/database';
import { DatabaseService } from '../database/database.service.js';
import { PaymentProvider } from '../infrastructure/payment.provider.js';
import { OrganizationService } from '../organizations/organization.service.js';
import type { UpdateFeatureInput, UpdatePlanInput } from './entitlement.schemas.js';
import { FeatureGuardService } from './feature-guard.service.js';

@Injectable()
export class EntitlementService {
  constructor(
    private readonly database: DatabaseService,
    private readonly organizations: OrganizationService,
    private readonly guard: FeatureGuardService,
    private readonly payments: PaymentProvider,
  ) {}

  plans() {
    return this.database.entitlementPlan.findMany({
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    });
  }

  features() {
    return this.database.entitlementFeature.findMany({ orderBy: { key: 'asc' } });
  }

  async grantInitial(
    tx: Prisma.TransactionClient,
    organizationId: string,
    tournamentId: string,
    actorUserId: string,
  ) {
    const plan = await tx.entitlementPlan.findUnique({ where: { code: 'FREE' } });
    if (!plan) throw this.notFound('FREE_PLAN_NOT_FOUND', 'The FREE plan has not been seeded.');
    const startsAt = new Date();
    const entitlement = await tx.tournamentEntitlement.create({
      data: {
        organizationId,
        tournamentId,
        planId: plan.id,
        startsAt,
        expiresAt: addValidityDays(startsAt, plan.validityDays),
        maxMatches: plan.maxMatches,
        entitlements: plan.entitlements as Prisma.InputJsonValue,
        planVersion: plan.version,
        assignedById: actorUserId,
        assignmentType: 'INITIAL_FREE',
      },
    });
    await tx.entitlementUsageLedger.create({
      data: {
        organizationId,
        tournamentId,
        entitlementId: entitlement.id,
        actorUserId,
        type: 'ENTITLEMENT_GRANTED',
        usedMatchesAfter: 0,
        idempotencyKey: `initial-grant:${tournamentId}`,
        reason: 'Initial FREE package assignment',
      },
    });
    return entitlement;
  }

  updatePlan(actorUserId: string, planId: string, input: UpdatePlanInput) {
    return this.database.$transaction(async (tx) => {
      const before = await tx.entitlementPlan.findUnique({ where: { id: planId } });
      if (!before) throw this.notFound('PLAN_NOT_FOUND', 'Plan not found.');
      const entitlements =
        input.entitlements === undefined &&
        input.maxMatches === undefined &&
        input.validityDays === undefined
          ? undefined
          : {
              ...(before.entitlements as Record<string, boolean | number | null>),
              ...(input.entitlements ?? {}),
              max_matches: input.maxMatches !== undefined ? input.maxMatches : before.maxMatches,
              validity_days:
                input.validityDays !== undefined ? input.validityDays : before.validityDays,
            };
      const after = await tx.entitlementPlan.update({
        where: { id: planId },
        data: {
          ...input,
          ...(entitlements ? { entitlements } : {}),
          version: { increment: 1 },
        } as Prisma.EntitlementPlanUpdateInput,
      });
      await tx.auditLog.create({
        data: {
          actorUserId,
          actorType: 'USER',
          action: 'entitlement.plan.updated',
          entityType: 'EntitlementPlan',
          entityId: planId,
          before: before as unknown as Prisma.InputJsonValue,
          after: after as unknown as Prisma.InputJsonValue,
        },
      });
      return after;
    });
  }

  updateFeature(actorUserId: string, key: string, input: UpdateFeatureInput) {
    return this.database.$transaction(async (tx) => {
      const before = await tx.entitlementFeature.findUnique({ where: { key } });
      if (!before) throw this.notFound('FEATURE_NOT_FOUND', 'Feature not found.');
      const after = await tx.entitlementFeature.update({
        where: { key },
        data: {
          ...(input.name !== undefined ? { name: input.name } : {}),
          ...(input.description !== undefined ? { description: input.description } : {}),
          ...(input.enabled !== undefined ? { enabled: input.enabled } : {}),
        },
      });
      await tx.auditLog.create({
        data: {
          actorUserId,
          actorType: 'USER',
          action: 'entitlement.feature.updated',
          entityType: 'EntitlementFeature',
          entityId: '00000000-0000-0000-0000-000000000000',
          before: before as unknown as Prisma.InputJsonValue,
          after: after as unknown as Prisma.InputJsonValue,
          metadata: { featureKey: key },
        },
      });
      return after;
    });
  }

  async tournament(userId: string, organizationId: string, tournamentId: string) {
    await this.organizations.assertPermissions(userId, organizationId, ['tournaments.read']);
    await this.requiredTournament(organizationId, tournamentId);
    const entitlement = await this.guard.summary(tournamentId);
    const ledger = await this.database.entitlementUsageLedger.findMany({
      where: { organizationId, tournamentId },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    return { entitlement, ledger };
  }

  async preview(userId: string, organizationId: string, tournamentId: string, planId: string) {
    await this.organizations.assertPermissions(userId, organizationId, ['tournaments.manage']);
    await this.requiredTournament(organizationId, tournamentId);
    const [current, plan] = await Promise.all([
      this.guard.summary(tournamentId),
      this.requiredPlan(planId),
    ]);
    if (!plan.enabled)
      throw new ConflictException({ code: 'PLAN_DISABLED', message: 'This plan is disabled.' });
    return {
      currentPlan: current.plan,
      proposedPlan: plan,
      preview: upgradePreview(
        {
          status: current.status,
          startsAt: current.startsAt,
          expiresAt: current.expiresAt,
          maxMatches: current.maxMatches,
          usedMatches: current.usedMatches,
          values: current.entitlements as EntitlementValues,
        },
        {
          maxMatches: plan.maxMatches,
          validityDays: plan.validityDays,
          values: plan.entitlements as EntitlementValues,
        },
        new Date(),
      ),
      paymentProvider: 'fake',
      amountMinor: 0,
    };
  }

  async upgrade(
    userId: string,
    organizationId: string,
    tournamentId: string,
    planId: string,
    idempotencyKey: string,
  ) {
    const preview = await this.preview(userId, organizationId, tournamentId, planId);
    const payment = await this.payments.charge(0, idempotencyKey);
    return this.database.$transaction(async (tx) => {
      await tx.$executeRaw(
        Prisma.sql`SELECT pg_advisory_xact_lock(hashtextextended(${tournamentId}, 0))`,
      );
      const duplicate = await tx.entitlementUsageLedger.findUnique({ where: { idempotencyKey } });
      if (duplicate) return this.guard.summary(tournamentId, tx);
      const current = await tx.tournamentEntitlement.findFirst({
        where: { tournamentId, status: { in: ['ACTIVE', 'EXPIRED'] } },
        orderBy: { createdAt: 'desc' },
      });
      if (!current) throw this.notFound('ENTITLEMENT_NOT_FOUND', 'Active entitlement not found.');
      const used = await tx.entitlementUsageLedger.count({
        where: { tournamentId, type: 'MATCH_STARTED', matchDelta: { gt: 0 } },
      });
      if (preview.proposedPlan.maxMatches !== null && used > preview.proposedPlan.maxMatches)
        throw new ConflictException({
          code: 'PLAN_BELOW_CURRENT_USAGE',
          message: 'The selected plan is below current match usage.',
        });
      const purchase = await tx.purchase.create({
        data: {
          organizationId,
          tournamentId,
          planId,
          purchaserUserId: userId,
          status: 'COMPLETED',
          amountMinor: 0,
          currency: 'BDT',
          idempotencyKey,
          metadata: { provider: 'fake', operation: 'UPGRADE' },
          completedAt: new Date(),
        },
      });
      await tx.paymentRecord.create({
        data: {
          purchaseId: purchase.id,
          provider: 'fake',
          providerReference: payment.reference,
          status: 'SUCCEEDED',
          amountMinor: 0,
          currency: 'BDT',
          rawSummary: { local: true },
          paidAt: new Date(),
        },
      });
      await tx.tournamentEntitlement.update({
        where: { id: current.id },
        data: { status: 'SUPERSEDED' },
      });
      const startsAt = new Date();
      const created = await tx.tournamentEntitlement.create({
        data: {
          organizationId,
          tournamentId,
          planId,
          startsAt,
          expiresAt: addValidityDays(startsAt, preview.proposedPlan.validityDays),
          maxMatches: preview.proposedPlan.maxMatches,
          entitlements: preview.proposedPlan.entitlements as Prisma.InputJsonValue,
          planVersion: preview.proposedPlan.version,
          assignedById: userId,
          assignmentType: 'LOCAL_FAKE_UPGRADE',
          sourceReference: payment.reference,
          supersedesId: current.id,
        },
      });
      await tx.entitlementUsageLedger.create({
        data: {
          organizationId,
          tournamentId,
          entitlementId: created.id,
          actorUserId: userId,
          type: 'UPGRADED',
          matchDelta: 0,
          usedMatchesAfter: used,
          idempotencyKey,
          reason: `Upgraded from entitlement ${current.id}`,
          metadata: { paymentProvider: 'fake', paymentReference: payment.reference },
        },
      });
      await this.audit(
        tx,
        organizationId,
        tournamentId,
        userId,
        'entitlement.upgraded',
        created.id,
        {
          previousEntitlementId: current.id,
          planId,
        },
      );
      return this.guard.summary(tournamentId, tx);
    });
  }

  async extend(
    userId: string,
    organizationId: string,
    tournamentId: string,
    days: number,
    idempotencyKey: string,
  ) {
    await this.organizations.assertPermissions(userId, organizationId, ['tournaments.manage']);
    const payment = await this.payments.charge(0, idempotencyKey);
    return this.database.$transaction(async (tx) => {
      await tx.$executeRaw(
        Prisma.sql`SELECT pg_advisory_xact_lock(hashtextextended(${tournamentId}, 0))`,
      );
      const duplicate = await tx.entitlementUsageLedger.findUnique({ where: { idempotencyKey } });
      if (duplicate) return this.guard.summary(tournamentId, tx);
      const current = await tx.tournamentEntitlement.findFirst({
        where: { tournamentId, status: { in: ['ACTIVE', 'EXPIRED'] } },
        orderBy: { createdAt: 'desc' },
      });
      if (!current) throw this.notFound('ENTITLEMENT_NOT_FOUND', 'Active entitlement not found.');
      const used = await tx.entitlementUsageLedger.count({
        where: { tournamentId, type: 'MATCH_STARTED', matchDelta: { gt: 0 } },
      });
      const purchase = await tx.purchase.create({
        data: {
          organizationId,
          tournamentId,
          planId: current.planId,
          purchaserUserId: userId,
          status: 'COMPLETED',
          amountMinor: 0,
          currency: 'BDT',
          idempotencyKey,
          metadata: { provider: 'fake', operation: 'EXTENSION', days },
          completedAt: new Date(),
        },
      });
      await tx.paymentRecord.create({
        data: {
          purchaseId: purchase.id,
          provider: 'fake',
          providerReference: payment.reference,
          status: 'SUCCEEDED',
          amountMinor: 0,
          currency: 'BDT',
          rawSummary: { local: true },
          paidAt: new Date(),
        },
      });
      const extensionBase = current.expiresAt > new Date() ? current.expiresAt : new Date();
      const expiresAt = addValidityDays(extensionBase, days);
      await tx.tournamentEntitlement.update({
        where: { id: current.id },
        data: { expiresAt, status: 'ACTIVE' },
      });
      await tx.entitlementUsageLedger.create({
        data: {
          organizationId,
          tournamentId,
          entitlementId: current.id,
          actorUserId: userId,
          type: 'EXTENDED',
          usedMatchesAfter: used,
          idempotencyKey,
          reason: `Extended by ${days} days`,
          metadata: { days, paymentProvider: 'fake', paymentReference: payment.reference },
        },
      });
      await this.audit(
        tx,
        organizationId,
        tournamentId,
        userId,
        'entitlement.extended',
        current.id,
        {
          days,
          expiresAt,
        },
      );
      return this.guard.summary(tournamentId, tx);
    });
  }

  async expireDue(now = new Date()) {
    const due = await this.database.tournamentEntitlement.findMany({
      where: { status: 'ACTIVE', expiresAt: { lte: now } },
      select: { id: true, organizationId: true, tournamentId: true },
    });
    for (const item of due) {
      await this.database.$transaction(async (tx) => {
        const updated = await tx.tournamentEntitlement.updateMany({
          where: { id: item.id, status: 'ACTIVE', expiresAt: { lte: now } },
          data: { status: 'EXPIRED' },
        });
        if (!updated.count) return;
        const used = await tx.entitlementUsageLedger.count({
          where: { tournamentId: item.tournamentId, type: 'MATCH_STARTED', matchDelta: { gt: 0 } },
        });
        await tx.entitlementUsageLedger.create({
          data: {
            organizationId: item.organizationId,
            tournamentId: item.tournamentId,
            entitlementId: item.id,
            type: 'EXPIRED',
            usedMatchesAfter: used,
            idempotencyKey: `expiry:${item.id}`,
            reason: 'Validity period elapsed',
          },
        });
      });
    }
    return { expired: due.length };
  }

  private requiredPlan(planId: string) {
    return this.database.entitlementPlan
      .findUnique({ where: { id: planId } })
      .then((plan) => plan ?? Promise.reject(this.notFound('PLAN_NOT_FOUND', 'Plan not found.')));
  }

  private async requiredTournament(organizationId: string, tournamentId: string) {
    const tournament = await this.database.tournament.findFirst({
      where: { id: tournamentId, organizationId, deletedAt: null },
      select: { id: true },
    });
    if (!tournament) throw this.notFound('TOURNAMENT_NOT_FOUND', 'Tournament not found.');
    return tournament;
  }

  private audit(
    tx: Prisma.TransactionClient,
    organizationId: string,
    tournamentId: string,
    actorUserId: string,
    action: string,
    entityId: string,
    after: unknown,
  ) {
    return tx.auditLog.create({
      data: {
        organizationId,
        tournamentId,
        actorUserId,
        actorType: 'USER',
        action,
        entityType: 'TournamentEntitlement',
        entityId,
        after: after as Prisma.InputJsonValue,
      },
    });
  }

  private notFound(code: string, message: string) {
    return new NotFoundException({ code, message });
  }
}
