import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
import { Inject, Injectable, Logger } from '@nestjs/common';
import nodemailer from 'nodemailer';
import { passwordResetMail } from '../auth/password';
import { portalPasswordResetMail } from '../portal/portal-mail';
import { withDatabase } from '../prisma/database';
import { PrismaService } from '../prisma/prisma.service';
import { SmtpAccess } from './smtp-access';

/** Versand-Debugmodus schreibt Belegmails hierhin, statt sie zuzustellen. */
export const MAIL_DEBUG_DIR = '/_debug';

type OutgoingMail = {
  to: string;
  subject: string;
  text: string;
  html: string;
};

/** Passwort-Reset. Das ist keine Belegmail und folgt dem Versand-Debugmodus nicht. */
@Injectable()
export class SmtpMailer {
  private readonly logger = new Logger(SmtpMailer.name);

  constructor(
    @Inject(SmtpAccess) private readonly smtp: SmtpAccess,
    @Inject(PrismaService) private readonly prisma: PrismaService,
  ) {}

  async sendReset(to: string, url: string): Promise<void> {
    await this.sendSmtp(to, passwordResetMail(url));
    this.logger.log(`Passwort-Reset an ${to} übergeben.`);
  }

  /** Portal-Passwort. Das ist keine Belegmail und folgt dem Versand-Debugmodus nicht. */
  async sendPortalPassword(to: string, url: string): Promise<void> {
    await this.sendSmtp(to, portalPasswordResetMail(url));
    this.logger.log(`Portal-Passwort an ${to} übergeben.`);
  }

  /** Portal-Einladung. Im Versand-Debugmodus entsteht eine Datei unter `/_debug` und kein SMTP-Versand. */
  sendPortalInvite(mail: OutgoingMail): Promise<void> {
    return this.sendOutgoing(mail, 'portal');
  }

  /**
   * Belegmail. Im Versand-Debugmodus entsteht eine Datei unter `/_debug`.
   * Die Patientenadresse steht in der Datei und erhält nichts.
   */
  sendOutgoing(mail: OutgoingMail, filePrefix: string): Promise<void> {
    return this.deliver(mail, filePrefix);
  }

  /** Schlägt fehl, wenn ohne Debugmodus kein SMTP-Zugang hinterlegt ist. */
  async assertConfigured(): Promise<void> {
    await this.smtp.requireConnection();
  }

  async debugEnabled(): Promise<boolean> {
    return withDatabase(async () => {
      const row = await this.prisma.mailDebugSettings.findUnique({ where: { singleton: 1 } });
      return row?.enabled ?? false;
    });
  }

  private async deliver(mail: OutgoingMail, filePrefix: string): Promise<void> {
    if (await this.debugEnabled()) {
      await this.writeDebug(mail, filePrefix);
      return;
    }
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
        to: mail.to,
        subject: mail.subject,
        text: mail.text,
        html: mail.html,
      });
    } finally {
      transport.close();
    }
    this.logger.log(`Mail „${mail.subject}“ an ${mail.to} übergeben.`);
  }

  private async sendSmtp(
    to: string,
    message: { subject: string; text: string; html: string },
  ): Promise<void> {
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
  }

  private async writeDebug(mail: OutgoingMail, filePrefix: string): Promise<void> {
    await mkdir(MAIL_DEBUG_DIR, { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const name = `${filePrefix}-${stamp}-${randomBytes(4).toString('hex')}.txt`;
    const body = [`To: ${mail.to}`, `Subject: ${mail.subject}`, '', mail.text, ''].join('\n');
    await writeFile(join(MAIL_DEBUG_DIR, name), body, 'utf8');
    this.logger.log(`Mail im Debugmodus abgelegt (${name}).`);
  }
}
