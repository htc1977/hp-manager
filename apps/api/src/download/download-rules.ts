import { createHash, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';

export const DOWNLOAD_CODE_ATTEMPTS = 5;
export const DOWNLOAD_CODE_COOLDOWN_MS = 60_000;
export const DOWNLOAD_CODE_TTL_MS = 15 * 60 * 1000;
export const DOWNLOAD_SESSION_TTL_MS = 30 * 60 * 1000;
export const DOWNLOAD_COOKIE = 'hp.download';

export const DOWNLOAD_MESSAGES = {
  invalidLink: 'Dieser Download-Link ist ungültig.',
  missingEmail:
    'Für diese Rechnung ist keine E-Mail hinterlegt. Der Code konnte nicht gesendet werden.',
  sendFailed: 'Der Code konnte nicht gesendet werden. Bitte versuchen Sie es später erneut.',
  expired: 'Der Code ist abgelaufen. Bitte fordern Sie einen neuen Code an.',
  wrong: 'Der Code ist falsch.',
  locked: 'Zu viele Fehlversuche. Bitte fordern Sie einen neuen Code an.',
  missingCode: 'Es liegt kein gültiger Code vor. Bitte fordern Sie einen neuen Code an.',
  fileMissing: 'Die Rechnung liegt nicht als Datei vor.',
} as const;

export type StoredCode = {
  codeHash: string;
  expiresAt: Date;
  attempts: number;
  consumedAt: Date | null;
  createdAt: Date;
};

export type CodeCheck =
  { ok: true } | { ok: false; reason: 'missing' | 'expired' | 'wrong' | 'locked' };

export function hashSecret(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

export function secretsMatch(storedHash: string, value: string): boolean {
  const actual = hashSecret(value);
  const left = Buffer.from(storedHash, 'hex');
  const right = Buffer.from(actual, 'hex');
  if (left.length === 0 || left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}

export function randomDownloadCode(): string {
  return String(randomInt(0, 1_000_000)).padStart(6, '0');
}

export function randomSessionToken(): string {
  return randomBytes(32).toString('hex');
}

/** Ein noch gültiger, unbenutzter Code der letzten Minute wird nicht ersetzt. */
export function codeOnCooldown(row: StoredCode | null, now: Date): boolean {
  if (!row || row.consumedAt) return false;
  if (row.expiresAt.getTime() <= now.getTime()) return false;
  return now.getTime() - row.createdAt.getTime() < DOWNLOAD_CODE_COOLDOWN_MS;
}

export function checkDownloadCode(row: StoredCode | null, code: string, now: Date): CodeCheck {
  if (!row || row.consumedAt) return { ok: false, reason: 'missing' };
  if (row.attempts >= DOWNLOAD_CODE_ATTEMPTS) return { ok: false, reason: 'locked' };
  if (row.expiresAt.getTime() <= now.getTime()) return { ok: false, reason: 'expired' };
  if (!secretsMatch(row.codeHash, code.trim())) {
    return {
      ok: false,
      reason: row.attempts + 1 >= DOWNLOAD_CODE_ATTEMPTS ? 'locked' : 'wrong',
    };
  }
  return { ok: true };
}

export function codeFailureMessage(reason: Exclude<CodeCheck, { ok: true }>['reason']): string {
  if (reason === 'expired') return DOWNLOAD_MESSAGES.expired;
  if (reason === 'wrong') return DOWNLOAD_MESSAGES.wrong;
  if (reason === 'locked') return DOWNLOAD_MESSAGES.locked;
  return DOWNLOAD_MESSAGES.missingCode;
}

export function maskEmail(email: string): string {
  const at = email.lastIndexOf('@');
  if (at <= 0 || at === email.length - 1) return 'die hinterlegte Adresse';
  return `${email.slice(0, 1)}***@${email.slice(at + 1)}`;
}

export function sentCodeMessage(input: {
  sent: boolean;
  maskedEmail: string;
  minutes: number;
  debug: boolean;
}): string {
  if (input.debug) {
    return input.sent
      ? `Der Code wurde im Versand-Debugmodus abgelegt und nicht versendet. Er ist ${input.minutes} Minuten gültig.`
      : 'Ein Code wurde bereits abgelegt. Bitte verwenden Sie diese Ablage.';
  }
  return input.sent
    ? `Der Code wurde an ${input.maskedEmail} gesendet. Er ist ${input.minutes} Minuten gültig.`
    : `Ein Code wurde bereits an ${input.maskedEmail} gesendet. Bitte verwenden Sie diese E-Mail.`;
}

export function readCookie(header: string | undefined, name: string): string | null {
  if (!header) return null;
  for (const part of header.split(';')) {
    const separator = part.indexOf('=');
    if (separator < 0) continue;
    const key = part.slice(0, separator).trim();
    if (key !== name) continue;
    const value = part.slice(separator + 1).trim();
    try {
      return decodeURIComponent(value);
    } catch {
      return value;
    }
  }
  return null;
}
