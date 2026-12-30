import {
  Inject,
  Injectable,
  NotFoundException,
  StreamableFile,
  UnauthorizedException,
  UnprocessableEntityException,
} from '@nestjs/common';
import type { AppConfig, CancellationStatus } from '@hp/shared';
import type { Response } from 'express';
import { APP_CONFIG } from '../config/app-config';
import { cancellationStatusOf, fileOf } from '../invoices/invoices.service';
import { SmtpMailer } from '../mail/smtp-mailer';
import { withDatabase } from '../prisma/database';
import { PrismaService } from '../prisma/prisma.service';
import { downloadCodeMail } from './download-mail';
import {
  DOWNLOAD_CODE_TTL_MS,
  DOWNLOAD_COOKIE,
  DOWNLOAD_MESSAGES,
  DOWNLOAD_SESSION_TTL_MS,
  checkDownloadCode,
  codeFailureMessage,
  codeOnCooldown,
  hashSecret,
  maskEmail,
  randomDownloadCode,
  randomSessionToken,
  readCookie,
  sentCodeMessage,
  type StoredCode,
} from './download-rules';

const CODE_MINUTES = DOWNLOAD_CODE_TTL_MS / 60_000;

@Injectable()
export class DownloadService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(SmtpMailer) private readonly mailer: SmtpMailer,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  async requestCode(token: string): Promise<{ sent: boolean; message: string }> {
    const invoice = await this.invoiceByToken(token);
    const now = new Date();
    const latest = await withDatabase(() => this.latestCode(invoice.id));
    const debug = await this.mailer.debugEnabled();
    if (codeOnCooldown(latest, now)) {
      return {
        sent: false,
        message: sentCodeMessage({
          sent: false,
          maskedEmail: maskEmail(invoice.email),
          minutes: CODE_MINUTES,
          debug,
        }),
      };
    }
    const code = randomDownloadCode();
    const created = await withDatabase(() =>
      this.prisma.invoiceDownloadCode.create({
        data: {
          invoiceId: invoice.id,
          codeHash: hashSecret(code),
          expiresAt: new Date(now.getTime() + DOWNLOAD_CODE_TTL_MS),
          attempts: 0,
          createdAt: now,
        },
      }),
    );
    const message = downloadCodeMail({ code, minutes: CODE_MINUTES, debug });
    try {
      await this.mailer.sendOutgoing({ to: invoice.email, ...message }, 'rechnung-code');
    } catch (error) {
      await this.prisma.invoiceDownloadCode
        .delete({ where: { id: created.id } })
        .catch(() => undefined);
      const text = error instanceof Error ? error.message : DOWNLOAD_MESSAGES.sendFailed;
      throw new UnprocessableEntityException(text || DOWNLOAD_MESSAGES.sendFailed);
    }
    return {
      sent: true,
      message: sentCodeMessage({
        sent: true,
        maskedEmail: maskEmail(invoice.email),
        minutes: CODE_MINUTES,
        debug,
      }),
    };
  }

  async verify(
    token: string,
    code: string,
    response: Response,
  ): Promise<{
    ready: true;
    number: string;
    title: string;
    grossAmount: string;
    cancellationStatus: CancellationStatus | null;
  }> {
    const invoice = await this.invoiceByToken(token);
    const now = new Date();
    const result = await withDatabase(() =>
      this.prisma.$transaction(async (tx) => {
        const row = await tx.invoiceDownloadCode.findFirst({
          where: { invoiceId: invoice.id },
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        });
        const stored: StoredCode | null = row
          ? {
              codeHash: row.codeHash,
              expiresAt: row.expiresAt,
              attempts: row.attempts,
              consumedAt: row.consumedAt,
              createdAt: row.createdAt,
            }
          : null;
        const check = checkDownloadCode(stored, code, now);
        if (!check.ok) {
          if ((check.reason === 'wrong' || check.reason === 'locked') && row) {
            await tx.invoiceDownloadCode.update({
              where: { id: row.id },
              data: { attempts: { increment: 1 } },
            });
          }
          return check;
        }
        await tx.invoiceDownloadCode.update({
          where: { id: row!.id },
          data: { consumedAt: now },
        });
        return { ok: true as const, codeId: row!.id };
      }),
    );
    if (!result.ok) {
      throw new UnauthorizedException(codeFailureMessage(result.reason));
    }
    const sessionToken = randomSessionToken();
    await withDatabase(() =>
      this.prisma.invoiceDownloadSession.create({
        data: {
          invoiceId: invoice.id,
          tokenHash: hashSecret(sessionToken),
          expiresAt: new Date(now.getTime() + DOWNLOAD_SESSION_TTL_MS),
          createdAt: now,
        },
      }),
    );
    response.cookie(DOWNLOAD_COOKIE, sessionToken, {
      httpOnly: true,
      sameSite: 'lax',
      secure: this.config.auth.cookieSecure,
      path: '/api/download',
      maxAge: DOWNLOAD_SESSION_TTL_MS,
    });
    return {
      ready: true,
      number: invoice.number,
      title: invoice.title,
      grossAmount: invoice.grossAmount,
      cancellationStatus: invoice.cancellationStatus,
    };
  }

  async session(
    cookieHeader: string | undefined,
    token: string,
  ): Promise<{
    ready: boolean;
    number?: string;
    title?: string;
    grossAmount?: string;
    cancellationStatus?: CancellationStatus | null;
  }> {
    const invoice = await this.invoiceByToken(token);
    const open = await this.sessionOpen(cookieHeader, invoice.id);
    if (!open) return { ready: false };
    return {
      ready: true,
      number: invoice.number,
      title: invoice.title,
      grossAmount: invoice.grossAmount,
      cancellationStatus: invoice.cancellationStatus,
    };
  }

  async pdf(cookieHeader: string | undefined, token: string): Promise<StreamableFile> {
    const invoice = await this.invoiceByToken(token);
    const open = await this.sessionOpen(cookieHeader, invoice.id);
    if (!open) {
      throw new UnauthorizedException(
        'Die Download-Sitzung ist abgelaufen. Bitte fordern Sie einen neuen Code an.',
      );
    }
    return fileOf(invoice.pdfPath, invoice.number);
  }

  private async invoiceByToken(token: string): Promise<{
    id: number;
    number: string;
    title: string;
    grossAmount: string;
    cancellationStatus: CancellationStatus | null;
    email: string;
    pdfPath: string;
  }> {
    const row = await withDatabase(() =>
      this.prisma.invoice.findUnique({
        where: { downloadToken: token },
        include: {
          patient: { select: { email: true } },
          cancelledBy: { select: { id: true } },
        },
      }),
    );
    if (!row) throw new NotFoundException(DOWNLOAD_MESSAGES.invalidLink);
    return {
      id: row.id,
      number: row.number,
      title: row.title,
      grossAmount: row.grossAmount.toFixed(2),
      cancellationStatus: cancellationStatusOf(row),
      email: row.patient.email,
      pdfPath: row.pdfPath,
    };
  }

  private latestCode(invoiceId: number): Promise<StoredCode | null> {
    return this.prisma.invoiceDownloadCode
      .findFirst({
        where: { invoiceId },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      })
      .then((row) =>
        row
          ? {
              codeHash: row.codeHash,
              expiresAt: row.expiresAt,
              attempts: row.attempts,
              consumedAt: row.consumedAt,
              createdAt: row.createdAt,
            }
          : null,
      );
  }

  private async sessionOpen(cookieHeader: string | undefined, invoiceId: number): Promise<boolean> {
    const token = readCookie(cookieHeader, DOWNLOAD_COOKIE);
    if (!token) return false;
    const row = await withDatabase(() =>
      this.prisma.invoiceDownloadSession.findUnique({ where: { tokenHash: hashSecret(token) } }),
    );
    if (!row || row.invoiceId !== invoiceId) return false;
    return row.expiresAt.getTime() > Date.now();
  }
}
