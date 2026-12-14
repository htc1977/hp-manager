import { createHash, randomBytes, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto';

const SCRYPT_N = 16_384;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const KEY_LENGTH = 32;

export const PLACEHOLDER_PASSWORD = 'CHANGE_ME';
export const PASSWORD_MAX_LENGTH = 200;
export const RESET_TTL_MS = 15 * 60 * 1000;
export const RESET_TOKEN_INVALID = 'Der Link ist ungültig oder abgelaufen.';

export function passwordError(password: string): string | null {
  if (password.length === 0 || password.length > PASSWORD_MAX_LENGTH) {
    return 'Das Passwort fehlt.';
  }
  if (password === PLACEHOLDER_PASSWORD) {
    return 'CHANGE_ME ist kein zulässiges Passwort.';
  }
  return null;
}

export function repeatedPasswordError(password: string, repeat: string): string | null {
  const invalid = passwordError(password);
  if (invalid) return invalid;
  if (password !== repeat) return 'Die Passwörter stimmen nicht überein.';
  return null;
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await scryptKey(password, salt, KEY_LENGTH, {
    N: SCRYPT_N,
    r: SCRYPT_R,
    p: SCRYPT_P,
  });
  return [
    'scrypt',
    String(SCRYPT_N),
    String(SCRYPT_R),
    String(SCRYPT_P),
    salt.toString('base64url'),
    key.toString('base64url'),
  ].join('$');
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const parts = stored.split('$');
  if (parts.length !== 6 || parts[0] !== 'scrypt') return false;
  const cost = Number(parts[1]);
  const r = Number(parts[2]);
  const p = Number(parts[3]);
  if (!Number.isInteger(cost) || !Number.isInteger(r) || !Number.isInteger(p)) return false;
  const salt = Buffer.from(parts[4] ?? '', 'base64url');
  const expected = Buffer.from(parts[5] ?? '', 'base64url');
  if (salt.length === 0 || expected.length === 0) return false;
  const key = await scryptKey(password, salt, expected.length, { N: cost, r, p });
  if (key.length !== expected.length) return false;
  return timingSafeEqual(key, expected);
}

export function newResetToken(): { token: string; tokenHash: string } {
  const token = randomBytes(32).toString('base64url');
  return { token, tokenHash: hashResetToken(token) };
}

export function hashResetToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export function resetExpiresAt(sentAt: Date): Date {
  return new Date(sentAt.getTime() + RESET_TTL_MS);
}

export function resetTokenUsable(
  token: { usedAt: Date | null; expiresAt: Date },
  now: Date,
): boolean {
  return token.usedAt === null && token.expiresAt.getTime() > now.getTime();
}

export function passwordResetMail(url: string): { subject: string; text: string; html: string } {
  const text = [
    'Guten Tag,',
    '',
    'für Ihr Konto wurde ein neues Passwort angefordert.',
    'Der Link gilt 15 Minuten und nur einmal:',
    '',
    url,
    '',
    'Wenn Sie das nicht waren, ignorieren Sie diese E-Mail.',
  ].join('\n');
  const html = `<p>Guten Tag,</p><p>für Ihr Konto wurde ein neues Passwort angefordert. Der Link gilt 15 Minuten und nur einmal:</p><p><a href="${escapeHtml(url)}">${escapeHtml(url)}</a></p><p>Wenn Sie das nicht waren, ignorieren Sie diese E-Mail.</p>`;
  return { subject: 'Passwort zurücksetzen', text, html };
}

function scryptKey(
  password: string,
  salt: Buffer,
  keyLength: number,
  options: { N: number; r: number; p: number },
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scryptCallback(password, salt, keyLength, options, (error, key) => {
      if (error) reject(error);
      else resolve(key as Buffer);
    });
  });
}

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}
