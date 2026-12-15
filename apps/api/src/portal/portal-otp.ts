import { createHash, randomInt, timingSafeEqual } from 'node:crypto';

export const PORTAL_OTP_TTL_MS = 10 * 60 * 1000;
export const PORTAL_OTP_ATTEMPTS = 5;
export const PORTAL_OTP_MINUTES = PORTAL_OTP_TTL_MS / 60_000;
export const PORTAL_OTP_NOTICE =
  'Wenn zu dieser Adresse ein eingerichtetes Portal-Konto besteht, haben wir einen Code gesendet. Er gilt 10 Minuten und nur einmal.';
export const PORTAL_LOGIN_FAILED = 'Anmeldung fehlgeschlagen.';

export type StoredPortalCode = {
  codeHash: string;
  expiresAt: Date;
  attempts: number;
  usedAt: Date | null;
};

export type PortalCodeCheck = { ok: true } | { ok: false; countAttempt: boolean };

export function randomPortalCode(): string {
  return String(randomInt(0, 1_000_000)).padStart(6, '0');
}

export function hashPortalCode(code: string): string {
  return createHash('sha256').update(code).digest('hex');
}

export function portalCodeExpiresAt(sentAt: Date): Date {
  return new Date(sentAt.getTime() + PORTAL_OTP_TTL_MS);
}

/** Falsche Eingaben zählen. Abgelaufene, verbrauchte oder gesperrte Codes zählen nicht. */
export function checkPortalCode(
  row: StoredPortalCode | null,
  code: string,
  now: Date,
): PortalCodeCheck {
  if (!row || row.usedAt) return { ok: false, countAttempt: false };
  if (row.attempts >= PORTAL_OTP_ATTEMPTS) return { ok: false, countAttempt: false };
  if (row.expiresAt.getTime() <= now.getTime()) return { ok: false, countAttempt: false };
  if (!/^\d{6}$/.test(code) || !codesMatch(row.codeHash, code)) {
    return { ok: false, countAttempt: true };
  }
  return { ok: true };
}

function codesMatch(storedHash: string, code: string): boolean {
  const actual = hashPortalCode(code);
  const left = Buffer.from(storedHash, 'hex');
  const right = Buffer.from(actual, 'hex');
  if (left.length === 0 || left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}
