import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { getApiConfig } from '@playsync/config';
import { verifyUnsubscribeToken } from '@playsync/config/unsubscribe';
import { DatabaseService } from '../database/database.service.js';
import { OrganizationService } from '../organizations/organization.service.js';

@Injectable()
export class NotificationService {
  constructor(
    private readonly database: DatabaseService,
    private readonly organizations: OrganizationService,
  ) {}

  private authorize(userId: string, organizationId: string) {
    return this.organizations.assertPermissions(userId, organizationId, ['organization.read']);
  }

  async list(
    userId: string,
    organizationId: string,
    query: { page: number; pageSize: number; unreadOnly: boolean },
  ) {
    await this.authorize(userId, organizationId);
    const where = {
      organizationId,
      userId,
      channel: 'IN_APP' as const,
      ...(query.unreadOnly ? { readAt: null } : {}),
    };
    const [total, items] = await Promise.all([
      this.database.notification.count({ where }),
      this.database.notification.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
        select: {
          id: true,
          type: true,
          status: true,
          title: true,
          body: true,
          data: true,
          readAt: true,
          createdAt: true,
        },
      }),
    ]);
    return { items, total, page: query.page, pageSize: query.pageSize };
  }

  async preferences(userId: string, organizationId: string) {
    await this.authorize(userId, organizationId);
    const user = await this.database.user.findFirst({
      where: { id: userId, deletedAt: null },
      select: { emailNotificationsEnabled: true, inAppNotificationsEnabled: true },
    });
    if (!user) throw new NotFoundException({ code: 'USER_NOT_FOUND', message: 'User not found.' });
    return {
      emailEnabled: user.emailNotificationsEnabled,
      inAppEnabled: user.inAppNotificationsEnabled,
    };
  }

  /**
   * Turns off email notifications for the user named by a signed unsubscribe token. Idempotent,
   * and deliberately unauthenticated so it works from any mail client (RFC 8058).
   */
  async unsubscribe(token: string) {
    const userId = verifyUnsubscribeToken(token, getApiConfig().auth.tokenSecret);
    if (!userId) {
      throw new BadRequestException({
        code: 'UNSUBSCRIBE_TOKEN_INVALID',
        message: 'This unsubscribe link is invalid.',
      });
    }
    const result = await this.database.user.updateMany({
      where: { id: userId, deletedAt: null },
      data: { emailNotificationsEnabled: false },
    });
    if (!result.count) {
      throw new BadRequestException({
        code: 'UNSUBSCRIBE_TOKEN_INVALID',
        message: 'This unsubscribe link is invalid.',
      });
    }
    await this.database.auditLog.create({
      data: {
        actorType: 'USER',
        actorUserId: userId,
        action: 'notification.email_unsubscribed',
        entityType: 'User',
        entityId: userId,
        after: { emailEnabled: false, via: 'unsubscribe_link' },
      },
    });
    return { unsubscribed: true };
  }

  async updatePreferences(
    userId: string,
    organizationId: string,
    input: { emailEnabled: boolean; inAppEnabled: boolean },
  ) {
    await this.authorize(userId, organizationId);
    await this.database.user.update({
      where: { id: userId },
      data: {
        emailNotificationsEnabled: input.emailEnabled,
        inAppNotificationsEnabled: input.inAppEnabled,
      },
    });
    await this.database.auditLog.create({
      data: {
        organizationId,
        actorType: 'USER',
        actorUserId: userId,
        action: 'notification.preferences_updated',
        entityType: 'User',
        entityId: userId,
        after: input,
      },
    });
    return input;
  }

  async markRead(userId: string, organizationId: string, notificationId: string) {
    await this.authorize(userId, organizationId);
    const updated = await this.database.notification.updateMany({
      where: { id: notificationId, organizationId, userId, channel: 'IN_APP' },
      data: { readAt: new Date(), status: 'READ' },
    });
    if (!updated.count)
      throw new NotFoundException({
        code: 'NOTIFICATION_NOT_FOUND',
        message: 'Notification not found.',
      });
    return { read: true };
  }
}
