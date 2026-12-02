import { createHash } from 'node:crypto';
import type { PrismaClient } from '@playsync/database';
import type { ApiConfig } from '@playsync/config';
import nodemailer from 'nodemailer';
import type { WorkerDependency } from './worker-runtime.js';

export type NotificationMailer = {
  send(input: { to: string; subject: string; text: string; html: string }): Promise<void>;
};

export async function deliverPendingNotifications(
  prisma: PrismaClient,
  mailer: NotificationMailer,
  now = new Date(),
) {
  const pending = await prisma.notification.findMany({
    where: { status: 'PENDING', availableAt: { lte: now } },
    orderBy: { createdAt: 'asc' },
    take: 25,
    include: {
      user: {
        select: {
          email: true,
          emailNotificationsEnabled: true,
          inAppNotificationsEnabled: true,
        },
      },
    },
  });
  let delivered = 0;
  for (const notification of pending) {
    const claimed = await prisma.notification.updateMany({
      where: { id: notification.id, status: 'PENDING' },
      data: { status: 'PROCESSING', attempts: { increment: 1 } },
    });
    if (!claimed.count) continue;
    try {
      if (notification.channel === 'EMAIL' && notification.user.emailNotificationsEnabled) {
        await mailer.send({
          to: notification.user.email,
          subject: notification.title,
          text: `${notification.body}\n\nManage notification preferences in your PlaySync dashboard.`,
          html: `<p>${escapeHtml(notification.body)}</p><p>Manage notification preferences in your PlaySync dashboard.</p>`,
        });
        const recipientHash = createHash('sha256')
          .update(notification.user.email.toLowerCase())
          .digest('hex');
        const domain = notification.user.email.split('@')[1];
        await prisma.emailDeliveryLog.create({
          data: {
            recipientHash,
            recipientHint: domain ? `***@${domain}` : null,
            templateKey: notification.type,
            subject: notification.title,
            status: 'SENT',
            sentAt: now,
          },
        });
      }
      await prisma.notification.update({
        where: { id: notification.id },
        data: {
          status: 'SENT',
          sentAt: now,
          failedAt: null,
          lastError: null,
        },
      });
      delivered++;
    } catch (error) {
      const attempts = notification.attempts + 1;
      const message = error instanceof Error ? error.message : 'Notification delivery failed.';
      const exhausted = attempts >= 5;
      await prisma.notification.update({
        where: { id: notification.id },
        data: {
          status: exhausted ? 'FAILED' : 'PENDING',
          availableAt: exhausted ? now : new Date(now.getTime() + attempts * 30_000),
          failedAt: exhausted ? now : null,
          lastError: message.slice(0, 2000),
        },
      });
    }
  }
  return delivered;
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => {
    const entities: Record<string, string> = {
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;',
    };
    return entities[character] ?? character;
  });
}

export function notificationDeliveryDependency(
  prisma: PrismaClient,
  smtp: ApiConfig['smtp'],
  intervalMs = 2_000,
): WorkerDependency {
  const transport = nodemailer.createTransport({
    host: smtp.host,
    port: smtp.port,
    secure: smtp.secure,
  });
  const mailer: NotificationMailer = {
    send: (message) => transport.sendMail({ from: smtp.from, ...message }).then(() => undefined),
  };
  let timer: NodeJS.Timeout | undefined;
  const run = () =>
    deliverPendingNotifications(prisma, mailer).catch(async (error: unknown) => {
      const message = error instanceof Error ? error.message : 'Unknown error';
      console.error(
        JSON.stringify({
          service: 'playsync-worker',
          event: 'notification_delivery_failed',
          message,
        }),
      );
      await prisma.backgroundJobFailure
        .create({
          data: {
            jobType: 'notification-delivery',
            errorMessage: message.slice(0, 2000),
            payloadSummary: { localWorker: true },
          },
        })
        .catch(() => undefined);
    });
  return {
    connect: async () => {
      await run();
      timer = setInterval(() => void run(), intervalMs);
      timer.unref();
    },
    disconnect: () => {
      if (timer) clearInterval(timer);
      transport.close();
    },
  };
}
