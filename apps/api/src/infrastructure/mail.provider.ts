import { Inject, Injectable, type OnApplicationShutdown } from '@nestjs/common';
import { getApiConfig } from '@playsync/config';
import nodemailer, { type Transporter } from 'nodemailer';
import { createHash } from 'node:crypto';
import { DatabaseService } from '../database/database.service.js';

export type MailMessage = { to: string; subject: string; text: string; html: string };

export abstract class MailProvider {
  abstract send(message: MailMessage): Promise<void>;
}

@Injectable()
export class SmtpMailProvider extends MailProvider implements OnApplicationShutdown {
  private readonly config = getApiConfig();
  private readonly transport: Transporter;

  constructor(@Inject(DatabaseService) private readonly database: DatabaseService) {
    super();
    this.transport = nodemailer.createTransport({
      host: this.config.smtp.host,
      port: this.config.smtp.port,
      secure: this.config.smtp.secure,
      ...(this.config.smtp.auth ? { auth: this.config.smtp.auth } : {}),
    });
  }

  async send(message: MailMessage): Promise<void> {
    const recipientHash = createHash('sha256').update(message.to.toLowerCase()).digest('hex');
    const domain = message.to.split('@')[1];
    try {
      await this.transport.sendMail({ from: this.config.smtp.from, ...message });
      await this.database.emailDeliveryLog.create({
        data: {
          recipientHash,
          recipientHint: domain ? `***@${domain}` : null,
          templateKey: 'transactional',
          subject: message.subject,
          status: 'SENT',
          sentAt: new Date(),
        },
      });
    } catch (error) {
      await this.database.emailDeliveryLog
        .create({
          data: {
            recipientHash,
            recipientHint: domain ? `***@${domain}` : null,
            templateKey: 'transactional',
            subject: message.subject,
            status: 'FAILED',
            errorMessage:
              error instanceof Error ? error.message.slice(0, 1000) : 'SMTP send failed',
          },
        })
        .catch(() => undefined);
      throw error;
    }
  }

  onApplicationShutdown(): void {
    this.transport.close();
  }
}
