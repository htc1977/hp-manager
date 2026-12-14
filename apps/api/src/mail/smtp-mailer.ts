import { Inject, Injectable, Logger } from '@nestjs/common';
import nodemailer from 'nodemailer';
import { passwordResetMail } from '../auth/password';
import { SmtpAccess } from './smtp-access';

/** Passwort-Reset. Das ist keine Belegmail und folgt dem Versand-Debugmodus nicht. */
@Injectable()
export class SmtpMailer {
  private readonly logger = new Logger(SmtpMailer.name);

  constructor(@Inject(SmtpAccess) private readonly smtp: SmtpAccess) {}

  async sendReset(to: string, url: string): Promise<void> {
    const message = passwordResetMail(url);
    const account = await this.smtp.requireConnection();
    const transport = nodemailer.createTransport({
      host: account.host,
      port: account.port,
      secure: account.secure,
      auth: { user: account.user, pass: account.password },
    });
    try {
      await transport.sendMail({
        from: account.fromName
          ? { name: account.fromName, address: account.fromAddress }
          : account.fromAddress,
        to,
        subject: message.subject,
        text: message.text,
        html: message.html,
      });
    } finally {
      transport.close();
    }
    this.logger.log(`Passwort-Reset an ${to} übergeben.`);
  }
}
