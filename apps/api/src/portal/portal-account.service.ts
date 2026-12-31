import {
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  UnauthorizedException,
  UnprocessableEntityException,
} from '@nestjs/common';
import type { PortalAccountStatus, PortalPrincipal } from '@hp/shared';
import { Prisma } from '@prisma/client';
import {
  LoginThrottle,
  PORTAL_CODE_COOLDOWN,
  PORTAL_CODE_LIMIT,
  PORTAL_CODE_REQUESTS,
  PORTAL_LOGIN_WINDOW_ATTEMPTS,
  portalCodeOnCooldown,
  portalWindowStart,
} from '../auth/login-throttle';
import { hashResetToken, newResetToken, resetTokenUsable } from '../auth/password';
import { emailError, emailKeyOf } from '../auth/user-rules';
import { SmtpMailer } from '../mail/smtp-mailer';
import { withDatabase } from '../prisma/database';
import { PrismaService } from '../prisma/prisma.service';
import {
  PORTAL_ALREADY_ACTIVE,
  PORTAL_EMAIL_TAKEN,
  PORTAL_INACTIVE,
  PORTAL_INVITE_FAILED,
  PORTAL_LINK_INVALID,
  PORTAL_MAIL_MISSING,
  PORTAL_REGISTER_INACTIVE,
  portalAccountInviteMail,
  portalLoginExpiresAt,
  portalOtpMail,
  portalPageBase,
  usablePatientEmail,
} from './portal-mail';
import {
  PORTAL_LOGIN_FAILED,
  PORTAL_OTP_ATTEMPTS,
  PORTAL_OTP_MINUTES,
  PORTAL_OTP_NOTICE,
  checkPortalCode,
  hashPortalCode,
  portalCodeExpiresAt,
  randomPortalCode,
} from './portal-otp';

const ENTITY = 'portal_account';

type PreparedInvite = {
  accountId: number;
  tokenId: number;
  token: string;
  email: string;
  patientName: string;
  created: boolean;
};

@Injectable()
export class PortalAccountService {
  private readonly logger = new Logger(PortalAccountService.name);

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(SmtpMailer) private readonly mail: SmtpMailer,
    @Inject(LoginThrottle) private readonly throttle: LoginThrottle,
  ) {}

  status(patientId: number): Promise<PortalAccountStatus> {
    return withDatabase(() => this.readStatus(patientId));
  }

  private async readStatus(patientId: number): Promise<PortalAccountStatus> {
    const patient = await this.prisma.patient.findUnique({
      where: { id: patientId },
      select: { id: true, email: true },
    });
    if (!patient) throw new NotFoundException('Patient nicht gefunden.');
    const [account, anamnesis] = await Promise.all([
      this.prisma.portalAccount.findUnique({
        where: { patientId },
        include: {
          inviteTokens: { orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: 1 },
        },
      }),
      this.prisma.anamnesis.findFirst({ where: { patientId, portal: true }, select: { id: true } }),
    ]);
    const invite = account?.inviteTokens[0] ?? null;
    return {
      state: !account ? 'none' : account.activatedAt ? 'active' : 'invited',
      email: patient.email,
      invitedAt: invite?.createdAt.toISOString() ?? null,
      inviteExpiresAt: invite?.expiresAt.toISOString() ?? null,
      anamnesisLinkSent: anamnesis !== null,
    };
  }

  async invite(patientId: number, pageBase: string, actor: string): Promise<PortalAccountStatus> {
    if (!portalPageBase(pageBase)) {
      throw new UnprocessableEntityException('Der Portal-Link konnte nicht gebildet werden.');
    }
    const prepared = await withDatabase(() => this.prepareInvite(patientId));
    const url = `${pageBase}/portal/einladung?token=${encodeURIComponent(prepared.token)}`;
    const message = portalAccountInviteMail({ patientName: prepared.patientName, url });
    try {
      await this.mail.sendPortalInvite({ to: prepared.email, ...message });
    } catch (error) {
      await this.discardInvite(prepared).catch(() => undefined);
      const name = error instanceof Error ? error.name : 'Versand';
      this.logger.error(`Portal-Einladung an ${prepared.email} fehlgeschlagen (${name}).`);
      throw new UnprocessableEntityException(PORTAL_INVITE_FAILED);
    }
    await withDatabase(async () => {
      const now = new Date();
      await this.prisma.portalInviteToken.updateMany({
        where: { accountId: prepared.accountId, usedAt: null, id: { not: prepared.tokenId } },
        data: { usedAt: now },
      });
      await this.prisma.auditEvent.create({
        data: {
          actor,
          at: now,
          entityType: ENTITY,
          entityId: String(prepared.accountId),
          before: Prisma.JsonNull,
          after: { invited: true },
        },
      });
    });
    return this.status(patientId);
  }

  async confirm(token: string): Promise<{ email: string }> {
    const now = new Date();
    const email = await withDatabase(() =>
      this.prisma.$transaction(async (tx) => {
        const row = await tx.portalInviteToken.findUnique({
          where: { tokenHash: hashResetToken(token) },
          include: { account: { include: { patient: true } } },
        });
        if (!row || !resetTokenUsable(row, now) || row.account.activatedAt) {
          throw new UnprocessableEntityException(PORTAL_LINK_INVALID);
        }
        if (!row.account.patient.active) {
          throw new UnprocessableEntityException(PORTAL_REGISTER_INACTIVE);
        }
        if (!usablePatientEmail(row.account.patient.email)) {
          throw new UnprocessableEntityException(PORTAL_MAIL_MISSING);
        }
        const consumed = await tx.portalInviteToken.updateMany({
          where: { id: row.id, usedAt: null, expiresAt: { gt: now } },
          data: { usedAt: now },
        });
        if (consumed.count !== 1) throw new UnprocessableEntityException(PORTAL_LINK_INVALID);
        const emailKey = emailKeyOf(row.account.patient.email);
        if (emailKey !== row.account.emailKey) {
          const taken = await tx.portalAccount.findUnique({ where: { emailKey } });
          if (taken && taken.id !== row.accountId) {
            throw new UnprocessableEntityException(PORTAL_EMAIL_TAKEN);
          }
        }
        await tx.portalAccount.update({
          where: { id: row.accountId },
          data: { emailKey, activatedAt: now },
        });
        await tx.portalInviteToken.updateMany({
          where: { accountId: row.accountId, usedAt: null },
          data: { usedAt: now },
        });
        await tx.auditEvent.create({
          data: {
            actor: row.account.patient.name,
            at: now,
            entityType: ENTITY,
            entityId: String(row.accountId),
            before: Prisma.JsonNull,
            after: { emailConfirmed: true },
          },
        });
        return row.account.patient.email.trim();
      }),
    );
    return { email };
  }

  async requestCode(email: string): Promise<string> {
    if (emailError(email)) return PORTAL_OTP_NOTICE;
    const key = emailKeyOf(email);
    const now = new Date();
    const account = await withDatabase(() =>
      this.prisma.portalAccount.findUnique({
        where: { emailKey: key },
        include: { patient: { select: { email: true, active: true } } },
      }),
    );
    const eligible = Boolean(
      account?.activatedAt && account.patient.active && usablePatientEmail(account.patient.email),
    );
    if (!eligible) {
      const blocked = this.throttle.portalUnknownBlocked(key, now.getTime());
      if (blocked === 'limit') return PORTAL_CODE_LIMIT;
      if (blocked === 'cooldown') return PORTAL_CODE_COOLDOWN;
      this.throttle.portalUnknownRecord(key, now.getTime());
      return PORTAL_OTP_NOTICE;
    }
    if (!account) return PORTAL_OTP_NOTICE;
    const window = await this.windowState(account.id, now);
    // Dieselbe Meldung wie bei der Anforderungsgrenze, damit die Antwort kein Konto verrät.
    if (
      window.attempts >= PORTAL_LOGIN_WINDOW_ATTEMPTS ||
      window.requests >= PORTAL_CODE_REQUESTS
    ) {
      return PORTAL_CODE_LIMIT;
    }
    if (portalCodeOnCooldown(window.lastCreatedAt, now)) return PORTAL_CODE_COOLDOWN;
    await this.issueCode(email);
    return PORTAL_OTP_NOTICE;
  }

  async login(email: string, code: string): Promise<PortalPrincipal> {
    const fail = new UnauthorizedException(PORTAL_LOGIN_FAILED);
    if (emailError(email)) throw fail;
    const now = new Date();
    const result = await withDatabase(() =>
      this.prisma.$transaction(async (tx) => {
        const account = await tx.portalAccount.findUnique({
          where: { emailKey: emailKeyOf(email) },
          include: { patient: { select: { id: true, name: true, active: true } } },
        });
        if (!account?.activatedAt || !account.patient.active) return { ok: false as const };
        const since = portalWindowStart(now);
        const recent = await tx.portalLoginCode.findMany({
          where: { accountId: account.id, createdAt: { gte: since } },
          select: { attempts: true },
        });
        const windowAttempts = recent.reduce((sum, item) => sum + item.attempts, 0);
        if (windowAttempts >= PORTAL_LOGIN_WINDOW_ATTEMPTS) return { ok: false as const };
        const row = await tx.portalLoginCode.findFirst({
          where: { accountId: account.id },
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        });
        const check = checkPortalCode(row, code.trim(), now);
        if (!check.ok || !row) {
          if (row && !check.ok && check.countAttempt) {
            await tx.portalLoginCode.update({
              where: { id: row.id },
              data: { attempts: { increment: 1 } },
            });
          }
          return { ok: false as const };
        }
        const consumed = await tx.portalLoginCode.updateMany({
          where: {
            id: row.id,
            usedAt: null,
            attempts: { lt: PORTAL_OTP_ATTEMPTS },
            expiresAt: { gt: now },
          },
          data: { usedAt: now },
        });
        if (consumed.count !== 1) return { ok: false as const };
        await tx.portalLoginCode.updateMany({
          where: { accountId: account.id, createdAt: { gte: since } },
          data: { attempts: 0 },
        });
        return {
          ok: true as const,
          principal: { patientId: account.patient.id, name: account.patient.name },
        };
      }),
    );
    if (!result.ok) throw fail;
    return result.principal;
  }

  private async windowState(
    accountId: number,
    now: Date,
  ): Promise<{ attempts: number; requests: number; lastCreatedAt: Date | null }> {
    const since = portalWindowStart(now);
    const rows = await withDatabase(() =>
      this.prisma.portalLoginCode.findMany({
        where: { accountId, createdAt: { gte: since } },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        select: { attempts: true, createdAt: true },
      }),
    );
    return {
      attempts: rows.reduce((sum, row) => sum + row.attempts, 0),
      requests: rows.length,
      lastCreatedAt: rows[0]?.createdAt ?? null,
    };
  }

  private async issueCode(email: string): Promise<void> {
    const account = await withDatabase(() =>
      this.prisma.portalAccount.findUnique({
        where: { emailKey: emailKeyOf(email) },
        include: { patient: { select: { email: true, active: true } } },
      }),
    );
    if (!account?.activatedAt || !account.patient.active) return;
    if (!usablePatientEmail(account.patient.email)) return;
    const now = new Date();
    const code = randomPortalCode();
    const created = await withDatabase(() =>
      this.prisma.portalLoginCode.create({
        data: {
          accountId: account.id,
          codeHash: hashPortalCode(code),
          expiresAt: portalCodeExpiresAt(now),
          createdAt: now,
        },
      }),
    );
    const debug = await this.mail.debugEnabled();
    try {
      await this.mail.sendOutgoing(
        {
          to: account.patient.email.trim(),
          ...portalOtpMail({ code, minutes: PORTAL_OTP_MINUTES, debug }),
        },
        'portal-code',
      );
    } catch (error) {
      await withDatabase(() =>
        this.prisma.portalLoginCode.delete({ where: { id: created.id } }),
      ).catch(() => undefined);
      const name = error instanceof Error ? error.name : 'Versand';
      this.logger.error(`Portal-Code an ${account.patient.email} fehlgeschlagen (${name}).`);
      return;
    }
    await withDatabase(() =>
      this.prisma.portalLoginCode.updateMany({
        where: { accountId: account.id, usedAt: null, id: { not: created.id } },
        data: { usedAt: now },
      }),
    );
  }

  private async prepareInvite(patientId: number): Promise<PreparedInvite> {
    return this.prisma.$transaction(async (tx) => {
      const patient = await tx.patient.findUnique({ where: { id: patientId } });
      if (!patient) throw new NotFoundException('Patient nicht gefunden.');
      if (!patient.active) throw new UnprocessableEntityException(PORTAL_INACTIVE);
      if (!usablePatientEmail(patient.email)) {
        throw new UnprocessableEntityException(PORTAL_MAIL_MISSING);
      }
      const emailKey = emailKeyOf(patient.email);
      const taken = await tx.portalAccount.findUnique({ where: { emailKey } });
      if (taken && taken.patientId !== patient.id) {
        throw new UnprocessableEntityException(PORTAL_EMAIL_TAKEN);
      }
      let account = await tx.portalAccount.findUnique({ where: { patientId: patient.id } });
      if (account?.activatedAt) throw new UnprocessableEntityException(PORTAL_ALREADY_ACTIVE);
      const now = new Date();
      let created = false;
      if (!account) {
        account = await tx.portalAccount.create({
          data: { patientId: patient.id, emailKey, createdAt: now },
        });
        created = true;
      } else if (account.emailKey !== emailKey) {
        account = await tx.portalAccount.update({
          where: { id: account.id },
          data: { emailKey },
        });
      }
      const issued = newResetToken();
      const token = await tx.portalInviteToken.create({
        data: {
          accountId: account.id,
          tokenHash: issued.tokenHash,
          expiresAt: portalLoginExpiresAt(now),
          createdAt: now,
        },
      });
      return {
        accountId: account.id,
        tokenId: token.id,
        token: issued.token,
        email: patient.email.trim(),
        patientName: patient.name,
        created,
      };
    });
  }

  private async discardInvite(prepared: PreparedInvite): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await tx.portalInviteToken.deleteMany({ where: { id: prepared.tokenId } });
      if (prepared.created) {
        await tx.portalAccount.delete({ where: { id: prepared.accountId } });
      }
    });
  }
}
