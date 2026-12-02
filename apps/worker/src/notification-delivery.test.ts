import { describe, expect, it, vi } from 'vitest';
import { deliverPendingNotifications } from './notification-delivery.js';

describe('notification delivery', () => {
  it('claims and completes a queued in-app notification without sending email', async () => {
    const notification = {
      id: 'notification-1',
      channel: 'IN_APP',
      title: 'Match started',
      body: 'A match has started.',
      type: 'match.start_match',
      attempts: 0,
      user: {
        email: 'member@example.test',
        emailNotificationsEnabled: true,
        inAppNotificationsEnabled: true,
      },
    };
    const prisma = {
      notification: {
        findMany: vi.fn().mockResolvedValue([notification]),
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
        update: vi.fn().mockResolvedValue({}),
      },
      emailDeliveryLog: { create: vi.fn() },
    };
    const mailer = { send: vi.fn() };
    await expect(deliverPendingNotifications(prisma as never, mailer)).resolves.toBe(1);
    expect(mailer.send).not.toHaveBeenCalled();
    expect(prisma.notification.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ status: 'SENT' }) }),
    );
  });

  it('requeues a failed email with bounded backoff', async () => {
    const prisma = {
      notification: {
        findMany: vi.fn().mockResolvedValue([
          {
            id: 'notification-2',
            channel: 'EMAIL',
            title: 'Match completed',
            body: 'A match has completed.',
            type: 'match.complete_match',
            attempts: 0,
            user: {
              email: 'member@example.test',
              emailNotificationsEnabled: true,
              inAppNotificationsEnabled: true,
            },
          },
        ]),
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
        update: vi.fn().mockResolvedValue({}),
      },
      emailDeliveryLog: { create: vi.fn() },
    };
    const mailer = { send: vi.fn().mockRejectedValue(new Error('SMTP unavailable')) };
    await expect(deliverPendingNotifications(prisma as never, mailer)).resolves.toBe(0);
    expect(prisma.notification.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: 'PENDING', lastError: 'SMTP unavailable' }),
      }),
    );
  });
});
