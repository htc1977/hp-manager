import {
  Inject,
  Injectable,
  UnauthorizedException,
  UnprocessableEntityException,
} from '@nestjs/common';
import {
  STAFF_OTP_EMAIL,
  STAFF_OTP_TOTP,
  type AppConfig,
  type AuthUser,
  type StaffOtpMethod,
  type StaffOtpSetup,
  type StaffOtpStatus,
} from '@hp/shared';
import { APP_CONFIG } from '../config/app-config';
import { decryptSecret, encryptSecret } from '../crypto/secret-box';
import { SmtpMailer } from '../mail/smtp-mailer';
import { withDatabase } from '../prisma/database';
import { PrismaService } from '../prisma/prisma.service';
import { emailError } from './user-rules';
import { verifyPassword } from './password';
import {
  hashStaffOtpCode,
  isStaffOtpMethod,
  normalizeStaffOtpCode,
  otpGloballyDisabled,
  randomStaffOtpCode,
  STAFF_OTP_ATTEMPTS,
  STAFF_OTP_CODE_INVALID,
  STAFF_OTP_EMAIL_MISSING,
  STAFF_OTP_FAILED,
  STAFF_OTP_MAIL_FAILED,
  STAFF_OTP_MINUTES,
  staffOtpCodesMatch,
  staffOtpExpiresAt,
  staffOtpMail,
  type PendingStaffOtp,
} from './staff-otp';
import { generateTotpSecret, totpAuthUrl, verifyTotp } from './totp';

type OtpUser = {
  id: number;
  username: string;
  displayName: string;
  email: string | null;
  passwordHash: string;
  otpMethod: string | null;
  otpSecretCipher: string | null;
  otpPendingMethod: string | null;
  otpPendingSecretCipher: string | null;
  otpPendingCodeHash: string | null;
  otpPendingExpiresAt: Date | null;
  otpPendingAttempts: number;
  role: { key: string };
};

@Injectable()
export class StaffOtpService {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(SmtpMailer) private readonly mail: SmtpMailer,
  ) {}

  globallyDisabled(): boolean {
    return otpGloballyDisabled();
  }

  status(userId: number): Promise<StaffOtpStatus> {
    return withDatabase(async () => {
      const user = await this.requireUser(userId);
      return this.toStatus(user);
    });
  }

  startSetup(
    userId: number,
    method: StaffOtpMethod,
    _actor: string,
    currentCode?: string,
    pendingDisable?: PendingStaffOtp,
  ): Promise<StaffOtpSetup> {
    return withDatabase(async () => {
      const user = await this.requireUser(userId);
      if (isStaffOtpMethod(user.otpMethod)) {
        const ok = await this.checkActive(user, currentCode ?? '', pendingDisable);
        if (!ok) throw new UnprocessableEntityException(STAFF_OTP_CODE_INVALID);
      }
      if (method === STAFF_OTP_EMAIL) {
        this.requireEmail(user);
      }
      const now = new Date();
      if (method === STAFF_OTP_TOTP) {
        const secret = generateTotpSecret();
        await this.prisma.user.update({
          where: { id: userId },
          data: {
            otpPendingMethod: STAFF_OTP_TOTP,
            otpPendingSecretCipher: encryptSecret(secret, this.config.secrets.encryptionKey),
            otpPendingCodeHash: null,
            otpPendingExpiresAt: staffOtpExpiresAt(now),
            otpPendingAttempts: 0,
          },
        });
        return {
          method,
          secret,
          otpauthUrl: totpAuthUrl({
            secret,
            username: user.username,
            issuer: 'Praxisverwaltung',
          }),
        };
      }
      const code = randomStaffOtpCode();
      await this.prisma.user.update({
        where: { id: userId },
        data: {
          otpPendingMethod: STAFF_OTP_EMAIL,
          otpPendingSecretCipher: null,
          otpPendingCodeHash: hashStaffOtpCode(code),
          otpPendingExpiresAt: staffOtpExpiresAt(now),
          otpPendingAttempts: 0,
        },
      });
      try {
        await this.sendEmailCode(user, code);
      } catch {
        await this.clearPending(userId);
        throw new UnprocessableEntityException(STAFF_OTP_MAIL_FAILED);
      }
      void _actor;
      return { method };
    });
  }

  confirmSetup(userId: number, code: string, actor: string): Promise<StaffOtpStatus> {
    return withDatabase(async () => {
      const user = await this.requireUser(userId);
      const method = user.otpPendingMethod;
      if (!isStaffOtpMethod(method)) {
        throw new UnprocessableEntityException('Es läuft keine OTP-Aktivierung.');
      }
      const ok = await this.checkPending(user, code);
      if (!ok) throw new UnprocessableEntityException(STAFF_OTP_CODE_INVALID);
      const now = new Date();
      await this.prisma.$transaction(async (tx) => {
        await tx.user.update({
          where: { id: userId },
          data: {
            otpMethod: method,
            otpSecretCipher: method === STAFF_OTP_TOTP ? user.otpPendingSecretCipher : null,
            otpEnabledAt: now,
            otpPendingMethod: null,
            otpPendingSecretCipher: null,
            otpPendingCodeHash: null,
            otpPendingExpiresAt: null,
            otpPendingAttempts: 0,
          },
        });
        await tx.auditEvent.create({
          data: {
            actor,
            at: now,
            entityType: 'user',
            entityId: String(userId),
            before: { otpEnabled: Boolean(user.otpMethod), otpMethod: user.otpMethod },
            after: { otpEnabled: true, otpMethod: method },
          },
        });
      });
      return this.toStatus(await this.requireUser(userId));
    });
  }

  async prepareActiveChallenge(userId: number): Promise<PendingStaffOtp | null> {
    return withDatabase(async () => {
      const user = await this.requireUser(userId);
      if (user.otpMethod !== STAFF_OTP_EMAIL) return null;
      this.requireEmail(user);
      const code = randomStaffOtpCode();
      try {
        await this.sendEmailCode(user, code);
      } catch {
        throw new UnprocessableEntityException(STAFF_OTP_MAIL_FAILED);
      }
      return {
        userId,
        method: STAFF_OTP_EMAIL,
        expiresAt: Date.now() + 10 * 60 * 1000,
        attempts: 0,
        emailCodeHash: hashStaffOtpCode(code),
      };
    });
  }

  disable(
    userId: number,
    password: string,
    code: string,
    actor: string,
    pendingDisable?: PendingStaffOtp,
  ): Promise<StaffOtpStatus> {
    return withDatabase(async () => {
      const user = await this.requireUser(userId);
      if (!isStaffOtpMethod(user.otpMethod)) {
        throw new UnprocessableEntityException('OTP ist nicht aktiv.');
      }
      const matches = await verifyPassword(password, user.passwordHash);
      if (!matches) throw new UnprocessableEntityException('Das Passwort ist falsch.');
      const ok = await this.checkActive(user, code, pendingDisable);
      if (!ok) throw new UnprocessableEntityException(STAFF_OTP_CODE_INVALID);
      const now = new Date();
      await this.prisma.$transaction(async (tx) => {
        await tx.user.update({
          where: { id: userId },
          data: {
            otpMethod: null,
            otpSecretCipher: null,
            otpEnabledAt: null,
            otpPendingMethod: null,
            otpPendingSecretCipher: null,
            otpPendingCodeHash: null,
            otpPendingExpiresAt: null,
            otpPendingAttempts: 0,
          },
        });
        await tx.auditEvent.create({
          data: {
            actor,
            at: now,
            entityType: 'user',
            entityId: String(userId),
            before: { otpEnabled: true, otpMethod: user.otpMethod },
            after: { otpEnabled: false, otpMethod: null },
          },
        });
      });
      return this.toStatus(await this.requireUser(userId));
    });
  }

  async beginLogin(user: AuthUser): Promise<PendingStaffOtp | null> {
    if (this.globallyDisabled()) return null;
    return withDatabase(async () => {
      const row = await this.requireUser(user.id);
      if (!isStaffOtpMethod(row.otpMethod)) return null;
      const pending: PendingStaffOtp = {
        userId: row.id,
        method: row.otpMethod,
        expiresAt: Date.now() + 10 * 60 * 1000,
        attempts: 0,
      };
      if (row.otpMethod === STAFF_OTP_EMAIL) {
        this.requireEmail(row);
        const code = randomStaffOtpCode();
        pending.emailCodeHash = hashStaffOtpCode(code);
        try {
          await this.sendEmailCode(row, code);
        } catch {
          throw new UnauthorizedException(STAFF_OTP_FAILED);
        }
      }
      return pending;
    });
  }

  async finishLogin(pending: PendingStaffOtp | undefined, code: string): Promise<AuthUser> {
    const fail = new UnauthorizedException(STAFF_OTP_FAILED);
    if (!pending || pending.expiresAt <= Date.now()) throw fail;
    if (pending.attempts >= STAFF_OTP_ATTEMPTS) throw fail;
    const normalized = normalizeStaffOtpCode(code);
    const user = await withDatabase(() => this.requireUser(pending.userId));
    const ok =
      pending.method === STAFF_OTP_TOTP
        ? this.checkTotp(user.otpSecretCipher, normalized)
        : Boolean(
            pending.emailCodeHash &&
            /^\d{6}$/.test(normalized) &&
            staffOtpCodesMatch(pending.emailCodeHash, normalized),
          );
    if (!ok) {
      pending.attempts += 1;
      throw fail;
    }
    return {
      id: user.id,
      username: user.username,
      displayName: user.displayName,
      role: user.role.key,
    };
  }

  private async checkPending(user: OtpUser, code: string): Promise<boolean> {
    const now = new Date();
    if (!user.otpPendingExpiresAt || user.otpPendingExpiresAt.getTime() <= now.getTime()) {
      return false;
    }
    if (user.otpPendingAttempts >= STAFF_OTP_ATTEMPTS) return false;
    const normalized = normalizeStaffOtpCode(code);
    const ok =
      user.otpPendingMethod === STAFF_OTP_TOTP
        ? this.checkTotp(user.otpPendingSecretCipher, normalized)
        : Boolean(
            user.otpPendingCodeHash &&
            /^\d{6}$/.test(normalized) &&
            staffOtpCodesMatch(user.otpPendingCodeHash, normalized),
          );
    if (!ok) {
      await this.prisma.user.update({
        where: { id: user.id },
        data: { otpPendingAttempts: { increment: 1 } },
      });
    }
    return ok;
  }

  private async checkActive(
    user: OtpUser,
    code: string,
    pending?: PendingStaffOtp,
  ): Promise<boolean> {
    const normalized = normalizeStaffOtpCode(code);
    if (user.otpMethod === STAFF_OTP_TOTP) {
      return this.checkTotp(user.otpSecretCipher, normalized);
    }
    if (user.otpMethod !== STAFF_OTP_EMAIL) return false;
    if (!pending || pending.userId !== user.id || pending.expiresAt <= Date.now()) return false;
    if (pending.attempts >= STAFF_OTP_ATTEMPTS) return false;
    const ok = Boolean(
      pending.emailCodeHash &&
      /^\d{6}$/.test(normalized) &&
      staffOtpCodesMatch(pending.emailCodeHash, normalized),
    );
    if (!ok) pending.attempts += 1;
    return ok;
  }

  private checkTotp(cipher: string | null, code: string): boolean {
    if (!cipher) return false;
    try {
      const secret = decryptSecret(cipher, this.config.secrets.encryptionKey);
      return verifyTotp(secret, code);
    } catch {
      return false;
    }
  }

  private async sendEmailCode(user: OtpUser, code: string): Promise<void> {
    const email = this.requireEmail(user);
    const debug = await this.mail.debugEnabled();
    await this.mail.sendOutgoing(
      {
        to: email,
        ...staffOtpMail({ code, minutes: STAFF_OTP_MINUTES, debug }),
      },
      'staff-otp',
    );
  }

  private requireEmail(user: OtpUser): string {
    const email = user.email?.trim() ?? '';
    if (emailError(email)) {
      throw new UnprocessableEntityException(STAFF_OTP_EMAIL_MISSING);
    }
    return email;
  }

  private async requireUser(userId: number): Promise<OtpUser> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: { role: true },
    });
    if (!user) throw new UnauthorizedException();
    return user;
  }

  private toStatus(user: OtpUser): StaffOtpStatus {
    return {
      enabled: isStaffOtpMethod(user.otpMethod),
      method: isStaffOtpMethod(user.otpMethod) ? user.otpMethod : null,
      emailAvailable: !emailError(user.email ?? ''),
      globallyDisabled: this.globallyDisabled(),
      pendingMethod: isStaffOtpMethod(user.otpPendingMethod) ? user.otpPendingMethod : null,
    };
  }

  private clearPending(userId: number): Promise<unknown> {
    return this.prisma.user.update({
      where: { id: userId },
      data: {
        otpPendingMethod: null,
        otpPendingSecretCipher: null,
        otpPendingCodeHash: null,
        otpPendingExpiresAt: null,
        otpPendingAttempts: 0,
      },
    });
  }
}
