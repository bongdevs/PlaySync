import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@playsync/database';
import { DatabaseService } from '../database/database.service.js';
import { CryptoService } from '../security/crypto.service.js';

type PageInput = { page: number; pageSize: number; search?: string };

@Injectable()
export class AdminService {
  constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(CryptoService) private readonly crypto: CryptoService,
  ) {}

  private page<T>(items: T[], total: number, input: PageInput) {
    return {
      items,
      total,
      page: input.page,
      pageSize: input.pageSize,
      pageCount: Math.ceil(total / input.pageSize),
    };
  }

  private audit(
    actorUserId: string,
    action: string,
    entityType: string,
    entityId: string,
    metadata: Prisma.InputJsonValue,
    organizationId?: string,
    tournamentId?: string,
  ) {
    return this.database.auditLog.create({
      data: {
        actorUserId,
        actorType: 'USER',
        action,
        entityType,
        entityId,
        metadata,
        organizationId: organizationId ?? null,
        tournamentId: tournamentId ?? null,
      },
    });
  }

  async dashboard() {
    const dayAgo = new Date(Date.now() - 86_400_000);
    const [
      users,
      organizations,
      tournaments,
      liveMatches,
      purchases,
      payments,
      failedJobs,
      failedOutbox,
      failedEmails,
      activeSessions,
      overlayConnections,
      storage,
      recentErrors,
      activeSupport,
    ] = await Promise.all([
      this.database.user.count({ where: { deletedAt: null } }),
      this.database.organization.count(),
      this.database.tournament.count(),
      this.database.match.count({ where: { status: { in: ['LIVE', 'PAUSED'] } } }),
      this.database.purchase.count(),
      this.database.paymentRecord.count(),
      this.database.backgroundJobFailure.count({ where: { resolvedAt: null } }),
      this.database.outboxEvent.count({ where: { status: { in: ['FAILED', 'DEAD_LETTER'] } } }),
      this.database.emailDeliveryLog.count({ where: { status: 'FAILED' } }),
      this.database.userSession.count({
        where: { status: 'ACTIVE', expiresAt: { gt: new Date() } },
      }),
      this.database.overlaySession.count({ where: { disconnectedAt: null } }),
      this.database.fileAsset.aggregate({ _sum: { byteSize: true }, _count: true }),
      this.database.errorOccurrence.count({ where: { occurredAt: { gte: dayAgo } } }),
      this.database.supportAccessGrant.count({
        where: { status: 'ACTIVE', expiresAt: { gt: new Date() } },
      }),
    ]);
    return {
      users,
      organizations,
      tournaments,
      liveMatches,
      purchases,
      payments,
      failedJobs: failedJobs + failedOutbox,
      failedEmails,
      realtimeConnections: activeSessions + overlayConnections,
      storageFiles: storage._count,
      storageBytes: Number(storage._sum.byteSize ?? 0n),
      recentErrors,
      activeSupport,
    };
  }

  async users(input: PageInput) {
    const where: Prisma.UserWhereInput = input.search
      ? {
          OR: [
            { email: { contains: input.search, mode: 'insensitive' } },
            { displayName: { contains: input.search, mode: 'insensitive' } },
          ],
          deletedAt: null,
        }
      : { deletedAt: null };
    const [items, total] = await Promise.all([
      this.database.user.findMany({
        where,
        select: {
          id: true,
          email: true,
          displayName: true,
          status: true,
          isPlatformAdmin: true,
          lastLoginAt: true,
          createdAt: true,
        },
        orderBy: { createdAt: 'desc' },
        skip: (input.page - 1) * input.pageSize,
        take: input.pageSize,
      }),
      this.database.user.count({ where }),
    ]);
    return this.page(items, total, input);
  }

  async organizations(input: PageInput) {
    const where: Prisma.OrganizationWhereInput = input.search
      ? {
          OR: [
            { name: { contains: input.search, mode: 'insensitive' } },
            { slug: { contains: input.search, mode: 'insensitive' } },
          ],
        }
      : {};
    const [items, total] = await Promise.all([
      this.database.organization.findMany({
        where,
        select: {
          id: true,
          name: true,
          slug: true,
          status: true,
          createdAt: true,
          _count: { select: { members: true, tournaments: true } },
        },
        orderBy: { createdAt: 'desc' },
        skip: (input.page - 1) * input.pageSize,
        take: input.pageSize,
      }),
      this.database.organization.count({ where }),
    ]);
    return this.page(items, total, input);
  }

  async tournaments(input: PageInput) {
    const where: Prisma.TournamentWhereInput = input.search
      ? {
          OR: [
            { name: { contains: input.search, mode: 'insensitive' } },
            { slug: { contains: input.search, mode: 'insensitive' } },
          ],
        }
      : {};
    const [items, total] = await Promise.all([
      this.database.tournament.findMany({
        where,
        select: {
          id: true,
          name: true,
          slug: true,
          status: true,
          organization: { select: { id: true, name: true } },
          _count: { select: { matches: true } },
          createdAt: true,
        },
        orderBy: { createdAt: 'desc' },
        skip: (input.page - 1) * input.pageSize,
        take: input.pageSize,
      }),
      this.database.tournament.count({ where }),
    ]);
    return this.page(items, total, input);
  }

  async operations(kind: string, input: PageInput) {
    const skip = (input.page - 1) * input.pageSize;
    if (kind === 'matches') {
      const [items, total] = await Promise.all([
        this.database.match.findMany({
          select: {
            id: true,
            status: true,
            scheduledAt: true,
            tournament: { select: { name: true } },
            participants: {
              select: { displayOrder: true, side: true, team: { select: { name: true } } },
              orderBy: { displayOrder: 'asc' },
            },
          },
          orderBy: { updatedAt: 'desc' },
          skip,
          take: input.pageSize,
        }),
        this.database.match.count(),
      ]);
      return this.page(items, total, input);
    }
    if (kind === 'jobs') {
      const [items, total] = await Promise.all([
        this.database.backgroundJobFailure.findMany({
          orderBy: { failedAt: 'desc' },
          skip,
          take: input.pageSize,
        }),
        this.database.backgroundJobFailure.count(),
      ]);
      return this.page(items, total, input);
    }
    if (kind === 'errors') {
      const [items, total] = await Promise.all([
        this.database.errorOccurrence.findMany({
          orderBy: { occurredAt: 'desc' },
          skip,
          take: input.pageSize,
        }),
        this.database.errorOccurrence.count(),
      ]);
      return this.page(items, total, input);
    }
    const delegates = {
      purchases: this.database.purchase,
      payments: this.database.paymentRecord,
      refunds: this.database.refundRecord,
      coupons: this.database.coupon,
      emails: this.database.emailDeliveryLog,
      flags: this.database.featureFlag,
      announcements: this.database.systemAnnouncement,
      notes: this.database.supportNote,
    } as const;
    const delegate = delegates[kind as keyof typeof delegates] as
      | {
          findMany(args: object): Promise<unknown[]>;
          count(): Promise<number>;
        }
      | undefined;
    if (!delegate) throw new NotFoundException('Unknown operations resource.');
    const [items, total] = await Promise.all([
      delegate.findMany({ orderBy: { createdAt: 'desc' }, skip, take: input.pageSize }),
      delegate.count(),
    ]);
    return this.page(items, total, input);
  }

  async auditLogs(input: PageInput) {
    const where: Prisma.AuditLogWhereInput = input.search
      ? {
          OR: [
            { action: { contains: input.search, mode: 'insensitive' } },
            { entityType: { contains: input.search, mode: 'insensitive' } },
          ],
        }
      : {};
    const [items, total] = await Promise.all([
      this.database.auditLog.findMany({
        where,
        include: { actorUser: { select: { displayName: true, email: true } } },
        orderBy: { createdAt: 'desc' },
        skip: (input.page - 1) * input.pageSize,
        take: input.pageSize,
      }),
      this.database.auditLog.count({ where }),
    ]);
    return this.page(items, total, input);
  }

  async reauthenticate(userId: string, sessionId: string, password: string) {
    const user = await this.database.user.findUnique({
      where: { id: userId },
      select: { passwordHash: true },
    });
    if (!user?.passwordHash || !(await this.crypto.verifyPassword(password, user.passwordHash))) {
      throw new ForbiddenException({ code: 'INVALID_PASSWORD', message: 'Password is incorrect.' });
    }
    await this.database.userSession.update({
      where: { id: sessionId },
      data: { reauthenticatedAt: new Date() },
    });
    return { reauthenticated: true, validForSeconds: 600 };
  }

  async security(userId: string) {
    return (
      (await this.database.platformAdminSecurity.findUnique({
        where: { userId },
        select: {
          twoFactorEnabled: true,
          twoFactorMethod: true,
          canReviewPayments: true,
          canChangeOwnership: true,
        },
      })) ?? {
        twoFactorEnabled: false,
        twoFactorMethod: null,
        canReviewPayments: false,
        canChangeOwnership: false,
      }
    );
  }

  async changeStatus(
    actorUserId: string,
    kind: 'user' | 'organization' | 'tournament',
    id: string,
    active: boolean,
    reason: string,
  ) {
    if (kind === 'user') {
      if (id === actorUserId && !active)
        throw new BadRequestException('You cannot suspend yourself.');
      const before = await this.database.user.findUnique({
        where: { id },
        select: { status: true },
      });
      if (!before) throw new NotFoundException('User not found.');
      const after = await this.database.user.update({
        where: { id },
        data: { status: active ? 'ACTIVE' : 'SUSPENDED' },
        select: { id: true, status: true },
      });
      await this.audit(actorUserId, active ? 'USER_REACTIVATED' : 'USER_SUSPENDED', 'User', id, {
        reason,
        before,
        after,
      });
      return after;
    }
    if (kind === 'organization') {
      const after = await this.database.organization.update({
        where: { id },
        data: { status: active ? 'ACTIVE' : 'SUSPENDED' },
        select: { id: true, status: true },
      });
      await this.audit(
        actorUserId,
        active ? 'ORGANIZATION_REACTIVATED' : 'ORGANIZATION_SUSPENDED',
        'Organization',
        id,
        { reason, after },
        id,
      );
      return after;
    }
    const tournament = await this.database.tournament.update({
      where: { id },
      data: { status: active ? 'ACTIVE' : 'SUSPENDED' },
      select: { id: true, status: true, organizationId: true },
    });
    await this.audit(
      actorUserId,
      active ? 'TOURNAMENT_REACTIVATED' : 'TOURNAMENT_SUSPENDED',
      'Tournament',
      id,
      { reason, after: tournament },
      tournament.organizationId,
      id,
    );
    return tournament;
  }

  async grantSupport(
    actorUserId: string,
    input: {
      organizationId: string;
      tournamentId?: string | undefined;
      reason: string;
      durationMinutes: number;
    },
  ) {
    const expiresAt = new Date(Date.now() + input.durationMinutes * 60_000);
    const grant = await this.database.supportAccessGrant.create({
      data: {
        adminUserId: actorUserId,
        organizationId: input.organizationId,
        tournamentId: input.tournamentId ?? null,
        reason: input.reason,
        expiresAt,
      },
    });
    await this.audit(
      actorUserId,
      'SUPPORT_ACCESS_GRANTED',
      'SupportAccessGrant',
      grant.id,
      {
        reason: input.reason,
        expiresAt: expiresAt.toISOString(),
      },
      input.organizationId,
      input.tournamentId,
    );
    return grant;
  }

  async activeSupport(actorUserId: string) {
    await this.database.supportAccessGrant.updateMany({
      where: { status: 'ACTIVE', expiresAt: { lte: new Date() } },
      data: { status: 'EXPIRED' },
    });
    return this.database.supportAccessGrant.findMany({
      where: { adminUserId: actorUserId, status: 'ACTIVE', expiresAt: { gt: new Date() } },
      include: {
        organization: { select: { name: true } },
        tournament: { select: { name: true } },
      },
      orderBy: { expiresAt: 'asc' },
    });
  }

  async revokeSupport(actorUserId: string, id: string, reason: string) {
    const grant = await this.database.supportAccessGrant.update({
      where: { id },
      data: { status: 'REVOKED', revokedAt: new Date() },
    });
    await this.audit(
      actorUserId,
      'SUPPORT_ACCESS_REVOKED',
      'SupportAccessGrant',
      id,
      {
        reason,
      },
      grant.organizationId,
      grant.tournamentId ?? undefined,
    );
    return grant;
  }

  async addNote(
    actorUserId: string,
    input: {
      organizationId: string;
      tournamentId?: string | undefined;
      subjectType: string;
      subjectId?: string | undefined;
      body: string;
      internalOnly: boolean;
    },
  ) {
    const note = await this.database.supportNote.create({
      data: {
        organizationId: input.organizationId,
        tournamentId: input.tournamentId ?? null,
        createdById: actorUserId,
        subjectType: input.subjectType,
        subjectId: input.subjectId ?? input.organizationId,
        body: input.body,
        visibility: input.internalOnly ? 'PLATFORM_ONLY' : 'ORGANIZATION_VISIBLE',
      },
    });
    await this.audit(
      actorUserId,
      'SUPPORT_NOTE_CREATED',
      'SupportNote',
      note.id,
      {
        subjectType: input.subjectType,
      },
      input.organizationId,
      input.tournamentId,
    );
    return note;
  }

  async saveCoupon(
    actorUserId: string,
    input: {
      code: string;
      description?: string | undefined;
      discountType: string;
      discountValue: number;
      currency: string;
      maxRedemptions?: number | undefined;
      validFrom?: Date | undefined;
      validUntil?: Date | undefined;
      enabled: boolean;
    },
  ) {
    if (input.validUntil && input.validFrom && input.validUntil <= input.validFrom) {
      throw new BadRequestException('Coupon expiry must follow its start.');
    }
    const coupon = await this.database.coupon.upsert({
      where: { code: input.code.toUpperCase() },
      create: {
        code: input.code.toUpperCase(),
        description: input.description ?? null,
        discountType: input.discountType,
        discountValue: input.discountValue,
        maxRedemptions: input.maxRedemptions ?? null,
        startsAt: input.validFrom ?? null,
        expiresAt: input.validUntil ?? null,
        enabled: input.enabled,
      },
      update: {
        description: input.description ?? null,
        discountType: input.discountType,
        discountValue: input.discountValue,
        maxRedemptions: input.maxRedemptions ?? null,
        startsAt: input.validFrom ?? null,
        expiresAt: input.validUntil ?? null,
        enabled: input.enabled,
      },
    });
    await this.audit(actorUserId, 'COUPON_SAVED', 'Coupon', coupon.id, { code: coupon.code });
    return coupon;
  }

  async saveFlag(
    actorUserId: string,
    input: {
      key: string;
      description: string;
      enabled: boolean;
      rules: Record<string, unknown>;
    },
  ) {
    const flag = await this.database.featureFlag.upsert({
      where: { key: input.key },
      create: { ...input, rules: input.rules as Prisma.InputJsonValue },
      update: { ...input, rules: input.rules as Prisma.InputJsonValue, version: { increment: 1 } },
    });
    await this.audit(actorUserId, 'FEATURE_FLAG_SAVED', 'FeatureFlag', actorUserId, {
      key: flag.key,
    });
    return flag;
  }

  async saveAnnouncement(
    actorUserId: string,
    input: {
      title: string;
      body: string;
      audience: string;
      status: 'DRAFT' | 'PUBLISHED';
      startsAt?: Date | undefined;
      endsAt?: Date | undefined;
    },
  ) {
    const announcement = await this.database.systemAnnouncement.create({
      data: {
        title: input.title,
        body: input.body,
        audience: input.audience,
        status: input.status,
        startsAt: input.startsAt ?? null,
        endsAt: input.endsAt ?? null,
        createdById: actorUserId,
      },
    });
    await this.audit(actorUserId, 'ANNOUNCEMENT_CREATED', 'SystemAnnouncement', announcement.id, {
      status: input.status,
    });
    return announcement;
  }

  async reviewPayment(
    actorUserId: string,
    paymentId: string,
    decision: 'APPROVED' | 'REJECTED',
    reason: string,
  ) {
    await this.requirePaymentPermission(actorUserId);
    const review = await this.database.manualPaymentReview.create({
      data: {
        paymentId,
        reviewerUserId: actorUserId,
        status: decision,
        reason,
        decisionNote: reason,
        reviewedAt: new Date(),
      },
    });
    await this.audit(actorUserId, 'MANUAL_PAYMENT_REVIEWED', 'PaymentRecord', paymentId, {
      decision,
      reason,
    });
    return review;
  }

  async refund(actorUserId: string, paymentId: string, amountMinor: number, reason: string) {
    await this.requirePaymentPermission(actorUserId);
    const payment = await this.database.paymentRecord.findUnique({ where: { id: paymentId } });
    if (!payment) throw new NotFoundException('Payment not found.');
    if (amountMinor > payment.amountMinor) throw new BadRequestException('Refund exceeds payment.');
    const refund = await this.database.refundRecord.create({
      data: {
        paymentId,
        reviewerUserId: actorUserId,
        status: 'COMPLETED',
        amountMinor,
        reason,
        providerReference: `fake_refund_${this.crypto.randomToken(12)}`,
        completedAt: new Date(),
      },
    });
    await this.audit(actorUserId, 'PAYMENT_REFUNDED', 'PaymentRecord', paymentId, {
      amountMinor,
      reason,
    });
    return refund;
  }

  private async requirePaymentPermission(userId: string) {
    const security = await this.database.platformAdminSecurity.findUnique({ where: { userId } });
    if (!security?.canReviewPayments) {
      throw new ForbiddenException({
        code: 'PAYMENT_REVIEW_PERMISSION_REQUIRED',
        message: 'Separate payment review authorization is required.',
      });
    }
  }

  async extendEntitlement(
    actorUserId: string,
    entitlementId: string,
    days: number,
    reason: string,
  ) {
    const current = await this.database.tournamentEntitlement.findUnique({
      where: { id: entitlementId },
    });
    if (!current) throw new NotFoundException('Entitlement not found.');
    const expiresAt = new Date(current.expiresAt.getTime() + days * 86_400_000);
    const updated = await this.database.tournamentEntitlement.update({
      where: { id: entitlementId },
      data: { expiresAt, status: 'ACTIVE' },
    });
    await this.audit(
      actorUserId,
      'ENTITLEMENT_EXTENDED_BY_ADMIN',
      'TournamentEntitlement',
      entitlementId,
      {
        days,
        reason,
        previousExpiry: current.expiresAt.toISOString(),
        expiresAt: expiresAt.toISOString(),
      },
      current.organizationId,
      current.tournamentId,
    );
    return updated;
  }

  async auditCsv(input: PageInput) {
    const result = await this.auditLogs({ ...input, pageSize: Math.min(input.pageSize, 100) });
    const escape = (value: string | undefined) => `"${(value ?? '').replaceAll('"', '""')}"`;
    return [
      ['created_at', 'action', 'entity_type', 'entity_id', 'actor_email'].map(escape).join(','),
      ...result.items.map((item) =>
        [
          item.createdAt.toISOString(),
          item.action,
          item.entityType,
          item.entityId,
          item.actorUser?.email,
        ]
          .map(escape)
          .join(','),
      ),
    ].join('\r\n');
  }
}
