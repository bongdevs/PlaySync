import { createUnsubscribeToken } from '@playsync/config/unsubscribe';
import { describe, expect, it, vi } from 'vitest';
import { NotificationService } from './notification.service.js';

const secret = 'notification-unsubscribe-test-secret-32-characters';
process.env.AUTH_TOKEN_SECRET = secret;
const userId = '3f1c2a5e-8b7d-4c1a-9e2f-0a1b2c3d4e5f';

function service(updated = 1) {
  const database = {
    user: { updateMany: vi.fn().mockResolvedValue({ count: updated }) },
    auditLog: { create: vi.fn() },
  };
  return { database, service: new NotificationService(database as never, {} as never) };
}

describe('NotificationService.unsubscribe', () => {
  it('turns email off for the user named by a valid token and audits it', async () => {
    const { database, service: notifications } = service();
    await expect(
      notifications.unsubscribe(createUnsubscribeToken(userId, secret)),
    ).resolves.toEqual({ unsubscribed: true });
    expect(database.user.updateMany).toHaveBeenCalledWith({
      where: { id: userId, deletedAt: null },
      data: { emailNotificationsEnabled: false },
    });
    expect(database.auditLog.create).toHaveBeenCalled();
  });

  it('rejects a forged token without touching the database', async () => {
    const { database, service: notifications } = service();
    await expect(
      notifications.unsubscribe(createUnsubscribeToken(userId, `${secret}-forged`)),
    ).rejects.toMatchObject({ response: { code: 'UNSUBSCRIBE_TOKEN_INVALID' } });
    expect(database.user.updateMany).not.toHaveBeenCalled();
  });

  it('rejects tokens for deleted users', async () => {
    const { service: notifications } = service(0);
    await expect(
      notifications.unsubscribe(createUnsubscribeToken(userId, secret)),
    ).rejects.toMatchObject({ response: { code: 'UNSUBSCRIBE_TOKEN_INVALID' } });
  });
});
