import { createHash } from 'node:crypto';
import type { PrismaClient } from '@playsync/database';
import type { ApiConfig } from '@playsync/config';
import { createUnsubscribeToken } from '@playsync/config/unsubscribe';
import nodemailer from 'nodemailer';
import type { WorkerDependency } from './worker-runtime.js';

export type NotificationMailer = {
  send(input: {
    to: string;
    subject: string;
    text: string;
    html: string;
    headers?: Record<string, string>;
  }): Promise<void>;
};

/** Where unsubscribe links point and the secret that signs them. */
export type UnsubscribeLinks = { apiUrl: string; webUrl: string; tokenSecret: string };

export function unsubscribeLinks(userId: string, links: UnsubscribeLinks) {
  const token = encodeURIComponent(createUnsubscribeToken(userId, links.tokenSecret));
  return {
    page: `${links.webUrl}/unsubscribe?token=${token}`,
    oneClick: `${links.apiUrl}/notifications/unsubscribe?token=${token}`,
  };
}

export async function deliverPendingNotifications(
  prisma: PrismaClient,
  mailer: NotificationMailer,
  now = new Date(),
  links?: UnsubscribeLinks,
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
        const unsubscribe = links ? unsubscribeLinks(notification.userId, links) : null;
        const footerText = unsubscribe
          ? `Stop these emails: ${unsubscribe.page}`
          : 'Manage notification preferences in your PlaySync dashboard.';
        const footerHtml = unsubscribe
          ? `<a href="${escapeHtml(unsubscribe.page)}">Stop these emails</a> or manage preferences in your PlaySync dashboard.`
          : 'Manage notification preferences in your PlaySync dashboard.';
        await mailer.send({
          to: notification.user.email,
          subject: notification.title,
          text: `${notification.body}\n\n${footerText}`,
          html: `<p>${escapeHtml(notification.body)}</p><p>${footerHtml}</p>`,
          ...(unsubscribe
            ? {
                headers: {
                  'List-Unsubscribe': `<${unsubscribe.oneClick}>`,
                  'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
                },
              }
            : {}),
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
  links?: UnsubscribeLinks,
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
    deliverPendingNotifications(prisma, mailer, new Date(), links).catch(async (error: unknown) => {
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
