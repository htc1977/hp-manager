import {
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  UnauthorizedException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { PASSWORD_RESET_NOTICE, type PortalAccountStatus, type PortalPrincipal } from '@hp/shared';
import { Prisma } from '@prisma/client';
import {
  hashPassword,
  hashResetToken,
  newResetToken,
  passwordError,
  repeatedPasswordError,
  RESET_TOKEN_INVALID,
  resetExpiresAt,
  resetTokenUsable,
  verifyPassword,
} from '../auth/password';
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
  portalPageBase,
  usablePatientEmail,
} from './portal-mail';

const ENTITY = 'portal_account';
const LOGIN_FAILED = 'Anmeldung fehlgeschlagen.';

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
  ) {}

  status(patientId: number): Promise<PortalAccountStatus> {
    return withDatabase(async () => {
      const patient = await this.prisma.patient.findUnique({
        where: { id: patientId },
        select: { id: true },
      });
      if (!patient) throw new NotFoundException('Patient nicht gefunden.');
      const account = await this.prisma.portalAccount.findUnique({ where: { patientId } });
      if (!account) return { state: 'none' };
      return { state: account.passwordHash ? 'active' : 'invited' };
    });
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
    return { state: 'invited' };
  }

  async register(token: string, password: string, passwordRepeat: string): Promise<void> {
    const secretError = repeatedPasswordError(password, passwordRepeat);
    if (secretError) throw new UnprocessableEntityException(secretError);
    const now = new Date();
    await withDatabase(() =>
      this.prisma.$transaction(async (tx) => {
        const row = await tx.portalInviteToken.findUnique({
          where: { tokenHash: hashResetToken(token) },
          include: { account: { include: { patient: true } } },
        });
        if (!row || !resetTokenUsable(row, now) || row.account.passwordHash) {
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
          data: {
            emailKey,
            passwordHash: await hashPassword(password),
            activatedAt: now,
          },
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
            after: { passwordSet: true },
          },
        });
      }),
    );
  }

  async login(email: string, password: string): Promise<PortalPrincipal> {
    const fail = new UnauthorizedException(LOGIN_FAILED);
    if (emailError(email) || passwordError(password)) throw fail;
    const account = await withDatabase(() =>
      this.prisma.portalAccount.findUnique({
        where: { emailKey: emailKeyOf(email) },
        include: { patient: { select: { id: true, name: true, active: true } } },
      }),
    );
    if (!account?.passwordHash || !account.patient.active) throw fail;
    const matches = await verifyPassword(password, account.passwordHash);
    if (!matches) throw fail;
    return { patientId: account.patient.id, name: account.patient.name };
  }

  async requestReset(email: string, pageBase: string, now = new Date()): Promise<void> {
    if (emailError(email) || !portalPageBase(pageBase)) return;
    await withDatabase(async () => {
      const account = await this.prisma.portalAccount.findUnique({
        where: { emailKey: emailKeyOf(email) },
        include: { patient: { select: { email: true, active: true } } },
      });
      if (!account?.passwordHash || !account.patient.active) return;
      if (!usablePatientEmail(account.patient.email)) return;
      const issued = newResetToken();
      await this.prisma.$transaction(async (tx) => {
        await tx.portalPasswordResetToken.updateMany({
          where: { accountId: account.id, usedAt: null },
          data: { usedAt: now },
        });
        await tx.portalPasswordResetToken.create({
          data: {
            accountId: account.id,
            tokenHash: issued.tokenHash,
            expiresAt: resetExpiresAt(now),
            createdAt: now,
          },
        });
      });
      const url = `${pageBase}/portal/passwort-zuruecksetzen?token=${encodeURIComponent(issued.token)}`;
      try {
        await this.mail.sendPortalPassword(account.patient.email.trim(), url);
      } catch (error) {
        const name = error instanceof Error ? error.name : 'Versand';
        this.logger.error(`Portal-Passwort an ${account.patient.email} fehlgeschlagen (${name}).`);
      }
    });
  }

  async confirmReset(
    token: string,
    password: string,
    passwordRepeat: string,
    now = new Date(),
  ): Promise<void> {
    const secretError = repeatedPasswordError(password, passwordRepeat);
    if (secretError) throw new UnprocessableEntityException(secretError);
    await withDatabase(() =>
      this.prisma.$transaction(async (tx) => {
        const row = await tx.portalPasswordResetToken.findUnique({
          where: { tokenHash: hashResetToken(token) },
          include: { account: { include: { patient: true } } },
        });
        if (!row || !resetTokenUsable(row, now) || !row.account.passwordHash) {
          throw new UnprocessableEntityException(RESET_TOKEN_INVALID);
        }
        if (!row.account.patient.active) {
          throw new UnprocessableEntityException(RESET_TOKEN_INVALID);
        }
        const consumed = await tx.portalPasswordResetToken.updateMany({
          where: { id: row.id, usedAt: null, expiresAt: { gt: now } },
          data: { usedAt: now },
        });
        if (consumed.count !== 1) throw new UnprocessableEntityException(RESET_TOKEN_INVALID);
        await tx.portalAccount.update({
          where: { id: row.accountId },
          data: { passwordHash: await hashPassword(password) },
        });
        await tx.portalPasswordResetToken.updateMany({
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
            after: { passwordChanged: true },
          },
        });
      }),
    );
  }

  resetNotice(): string {
    return PASSWORD_RESET_NOTICE;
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
      if (account?.passwordHash) throw new UnprocessableEntityException(PORTAL_ALREADY_ACTIVE);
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
