import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { DEFAULT_BRANDING_COLORS, type AppConfig } from '@hp/shared';
import nodemailer from 'nodemailer';
import { brandingDir } from '../admin/branding-logo';
import { logoPng } from '../admin/logo-png';
import { passwordResetMail } from '../auth/password';
import { APP_CONFIG } from '../config/app-config';
import { withDatabase } from '../prisma/database';
import { PrismaService } from '../prisma/prisma.service';
import {
  MAIL_LOGO_CID,
  wrapMailHtml,
  type MailColors,
  type MailLayout,
  type MailPractice,
} from './mail-layout';
import {
  applyMailTemplate,
  withTemplate,
  type MailContent,
  type MailTemplateContext,
  type TemplatedMail,
} from './mail-template';
import { SmtpAccess, type SmtpConnection } from './smtp-access';

function transportOptions(account: SmtpConnection) {
  return {
    host: account.host,
    port: account.port,
    secure: account.secure,
    requireTLS: !account.secure && account.requireTls,
    auth: { user: account.user, pass: account.password },
  };
}

/** Versand-Debugmodus schreibt Belegmails hierhin, statt sie zuzustellen. */
export const MAIL_DEBUG_DIR = '/_debug';

type OutgoingMail = MailContent & {
  to: string;
  template?: MailTemplateContext;
};

type PreparedMail = MailContent & {
  to: string;
  logo: Buffer | null;
};

export function smtpTestMail(): TemplatedMail {
  return withTemplate(
    {
      subject: 'SMTP-Test der Praxisverwaltung',
      text: 'Diese Testmail bestätigt, dass der SMTP-Versand eingerichtet ist.',
      html: '<p>Diese Testmail bestätigt, dass der SMTP-Versand eingerichtet ist.</p>',
    },
    { kind: 'smtp_test' },
  );
}

/** Passwort-Reset. Das ist keine Belegmail und folgt dem Versand-Debugmodus nicht. */
@Injectable()
export class SmtpMailer {
  private readonly logger = new Logger(SmtpMailer.name);

  constructor(
    @Inject(SmtpAccess) private readonly smtp: SmtpAccess,
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  async sendReset(to: string, url: string): Promise<void> {
    await this.sendSmtp(to, passwordResetMail(url));
    this.logger.log(`Passwort-Reset an ${to} übergeben.`);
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
    const prepared = await this.prepare(mail);
    if (await this.debugEnabled()) {
      await this.writeDebug(prepared, filePrefix);
      return;
    }
    const account = await this.smtp.requireConnection();
    const transport = nodemailer.createTransport(transportOptions(account));
    try {
      await transport.sendMail(this.message(account, prepared));
    } finally {
      transport.close();
    }
    this.logger.log(`Mail „${prepared.subject}“ an ${mail.to} übergeben.`);
  }

  async verifyConnection(): Promise<void> {
    const account = await this.smtp.requireConnection();
    const transport = nodemailer.createTransport(transportOptions(account));
    try {
      await transport.verify();
    } finally {
      transport.close();
    }
  }

  async sendTest(to: string): Promise<void> {
    await this.sendSmtp(to, smtpTestMail());
  }

  /** Layout für die Vorschau. Das Logo kommt als Daten-URL, weil der Browser kein `cid:` kennt. */
  async previewLayout(): Promise<{ layout: MailLayout; logoUrl: string | null }> {
    const layout = await this.layout();
    const logo = layout.logoCid ? await logoPng(brandingDir(this.config.paths.data)) : null;
    return { layout, logoUrl: logo ? `data:image/png;base64,${logo.toString('base64')}` : null };
  }

  private async sendSmtp(to: string, message: TemplatedMail): Promise<void> {
    const prepared = await this.prepare({ to, ...message });
    const account = await this.smtp.requireConnection();
    const transport = nodemailer.createTransport(transportOptions(account));
    try {
      await transport.sendMail(this.message(account, prepared));
    } finally {
      transport.close();
    }
  }

  private message(account: SmtpConnection, mail: PreparedMail) {
    return {
      from: account.fromName
        ? { name: account.fromName, address: account.fromAddress }
        : account.fromAddress,
      to: mail.to,
      subject: mail.subject,
      text: mail.text,
      html: mail.html,
      attachments: mail.logo
        ? [
            {
              filename: 'logo.png',
              content: mail.logo,
              cid: MAIL_LOGO_CID,
              contentType: 'image/png',
            },
          ]
        : [],
    };
  }

  private async prepare(mail: OutgoingMail): Promise<PreparedMail> {
    const layout = await this.layout();
    const content = await this.content(mail, layout.practice);
    return {
      to: mail.to,
      subject: content.subject,
      text: content.text,
      html: wrapMailHtml(content.html, layout),
      logo: layout.logoCid ? await logoPng(brandingDir(this.config.paths.data)) : null,
    };
  }

  /** Eigene Vorlage der Mail-Art. Jeder Fehler führt zurück zum Standardtext. */
  private async content(mail: OutgoingMail, practice: MailPractice): Promise<MailContent> {
    const kind = mail.template?.kind;
    if (!kind) return mail;
    const warn = (error: unknown) => {
      const reason = error instanceof Error ? error.message : 'unbekannter Fehler';
      this.logger.warn(
        `E-Mail-Vorlage ${kind} fehlgeschlagen, Standardtext wird verwendet: ${reason}`,
      );
    };
    try {
      const stored = await this.prisma.mailTemplate.findUnique({ where: { kind } });
      return applyMailTemplate(mail, stored, practice, warn);
    } catch (error) {
      warn(error);
      return mail;
    }
  }

  private async layout(): Promise<MailLayout> {
    const [practice, logo, colors] = await Promise.all([
      this.practice(),
      logoPng(brandingDir(this.config.paths.data)),
      this.colors(),
    ]);
    return { practice, logoCid: logo ? MAIL_LOGO_CID : null, colors };
  }

  private colors(): Promise<MailColors> {
    return withDatabase(async () => {
      try {
        const row = await this.prisma.appSetting.findUnique({ where: { singleton: 1 } });
        if (!row) return { ...DEFAULT_BRANDING_COLORS };
        return {
          paper: row.colorPaper,
          card: row.colorCard,
          ink: row.colorInk,
          accent: row.colorAccent,
          line: row.colorLine,
        };
      } catch {
        return { ...DEFAULT_BRANDING_COLORS };
      }
    });
  }

  private practice(): Promise<MailPractice> {
    return withDatabase(async () => {
      const row = await this.prisma.practice.findFirst({ orderBy: { id: 'asc' } });
      return {
        name: row?.name ?? '',
        street: row?.street ?? '',
        postalCode: row?.postalCode ?? '',
        city: row?.city ?? '',
        email: row?.email ?? '',
        phone: row?.phone ?? '',
      };
    });
  }

  private async writeDebug(mail: PreparedMail, filePrefix: string): Promise<void> {
    await mkdir(MAIL_DEBUG_DIR, { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const base = `${filePrefix}-${stamp}-${randomBytes(4).toString('hex')}`;
    const body = [`To: ${mail.to}`, `Subject: ${mail.subject}`, '', mail.text, ''].join('\n');
    await writeFile(join(MAIL_DEBUG_DIR, `${base}.txt`), body, 'utf8');
    await writeFile(join(MAIL_DEBUG_DIR, `${base}.html`), mail.html, 'utf8');
    if (mail.logo) {
      await writeFile(join(MAIL_DEBUG_DIR, `${base}.png`), mail.logo);
    }
    this.logger.log(`Mail im Debugmodus abgelegt (${base}.txt).`);
  }
}
