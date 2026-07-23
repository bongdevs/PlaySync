import { Injectable, type OnApplicationShutdown } from '@nestjs/common';
import { getApiConfig } from '@playsync/config';
import nodemailer, { type Transporter } from 'nodemailer';

export type MailMessage = { to: string; subject: string; text: string; html: string };

export abstract class MailProvider {
  abstract send(message: MailMessage): Promise<void>;
}

@Injectable()
export class SmtpMailProvider extends MailProvider implements OnApplicationShutdown {
  private readonly config = getApiConfig();
  private readonly transport: Transporter;

  constructor() {
    super();
    this.transport = nodemailer.createTransport({
      host: this.config.smtp.host,
      port: this.config.smtp.port,
      secure: this.config.smtp.secure,
    });
  }

  async send(message: MailMessage): Promise<void> {
    await this.transport.sendMail({ from: this.config.smtp.from, ...message });
  }

  onApplicationShutdown(): void {
    this.transport.close();
  }
}
