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

describe('notification unsubscribe links', () => {
  it('adds a signed footer link and RFC 8058 one-click headers to emails', async () => {
    const prisma = {
      notification: {
        findMany: vi.fn().mockResolvedValue([
          {
            id: 'notification-3',
            userId: '3f1c2a5e-8b7d-4c1a-9e2f-0a1b2c3d4e5f',
            channel: 'EMAIL',
            title: 'Match started',
            body: 'A match has started.',
            type: 'match.start_match',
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
    const mailer = { send: vi.fn().mockResolvedValue(undefined) };
    await deliverPendingNotifications(prisma as never, mailer, new Date(), {
      apiUrl: 'http://api.test',
      webUrl: 'http://web.test',
      tokenSecret: 'unsubscribe-test-secret-at-least-32-characters',
    });
    const message = mailer.send.mock.calls[0]?.[0] as {
      text: string;
      headers: Record<string, string>;
    };
    expect(message.text).toContain('http://web.test/unsubscribe?token=');
    expect(message.headers['List-Unsubscribe']).toMatch(
      /^<http:\/\/api\.test\/notifications\/unsubscribe\?token=.+>$/,
    );
    expect(message.headers['List-Unsubscribe-Post']).toBe('List-Unsubscribe=One-Click');
  });
});
