import { withTemplate, type TemplatedMail } from '../mail/mail-template';
import { createHash, randomInt, timingSafeEqual } from 'node:crypto';
import { STAFF_OTP_EMAIL, STAFF_OTP_TOTP, type StaffOtpMethod } from '@hp/shared';
import { escapeHtml, mailCode } from '../mail/mail-layout';

export const STAFF_OTP_TTL_MS = 10 * 60 * 1000;
export const STAFF_OTP_ATTEMPTS = 5;
export const STAFF_OTP_MINUTES = STAFF_OTP_TTL_MS / 60_000;
export const STAFF_OTP_FAILED = 'Anmeldung fehlgeschlagen.';
export const STAFF_OTP_CODE_INVALID = 'Der Code ist ungültig oder abgelaufen.';
export const STAFF_OTP_EMAIL_MISSING =
  'Für OTP per E-Mail braucht das Konto eine gültige E-Mail-Adresse.';
export const STAFF_OTP_MAIL_FAILED = 'Die E-Mail mit dem Code konnte nicht versendet werden.';

export type PendingStaffOtp = {
  userId: number;
  method: StaffOtpMethod;
  expiresAt: number;
  attempts: number;
  emailCodeHash?: string;
};

export function otpGloballyDisabled(value = process.env.DISABLE_OTP): boolean {
  if (!value) return false;
  return ['1', 'true', 'yes', 'on'].includes(value.trim().toLowerCase());
}

export function isStaffOtpMethod(value: string | null | undefined): value is StaffOtpMethod {
  return value === STAFF_OTP_TOTP || value === STAFF_OTP_EMAIL;
}

export function randomStaffOtpCode(): string {
  return String(randomInt(0, 1_000_000)).padStart(6, '0');
}

export function hashStaffOtpCode(code: string): string {
  return createHash('sha256').update(code).digest('hex');
}

export function staffOtpExpiresAt(sentAt: Date): Date {
  return new Date(sentAt.getTime() + STAFF_OTP_TTL_MS);
}

export function staffOtpMail(input: {
  code: string;
  minutes: number;
  debug: boolean;
}): TemplatedMail {
  const note = input.debug
    ? 'Dies ist eine Debug-Ablage. Es wurde keine Mail an die Mitarbeiteradresse versendet.'
    : null;
  const text = [
    note,
    `Ihr Code für die Mitarbeiter-Anmeldung lautet ${input.code}.`,
    `Er gilt ${input.minutes} Minuten und nur einmal.`,
    'Wenn Sie diese E-Mail nicht erwarten, ignorieren Sie sie.',
  ]
    .filter((line): line is string => line !== null)
    .join('\n\n');
  const html = `${note ? `<p>${escapeHtml(note)}</p>` : ''}<p>Ihr Code für die Mitarbeiter-Anmeldung:</p>${mailCode(input.code, `Er gilt ${input.minutes} Minuten und nur einmal.`)}<p>Wenn Sie diese E-Mail nicht erwarten, ignorieren Sie sie.</p>`;
  return withTemplate(
    {
      subject: input.debug
        ? '[DEBUG] Ihr Code für die Mitarbeiter-Anmeldung'
        : 'Ihr Code für die Mitarbeiter-Anmeldung',
      text,
      html,
    },
    {
      kind: 'staff_code',
      code: { value: input.code, validity: `Er gilt ${input.minutes} Minuten und nur einmal.` },
      debugNote: note,
    },
  );
}

export function staffOtpCodesMatch(storedHash: string, code: string): boolean {
  const actual = hashStaffOtpCode(code);
  const left = Buffer.from(storedHash, 'hex');
  const right = Buffer.from(actual, 'hex');
  if (left.length === 0 || left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}

export function normalizeStaffOtpCode(code: string): string {
  return code.replace(/\s+/g, '');
}
