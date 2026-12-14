import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';

const PREFIX = 'v1';

/** Der Prozess startet auch mit einem Platzhalter. Speichern und Lesen dann nicht. */
export function encryptionKeyError(key: string): string | null {
  if (key.trim().length < 16) return 'Der Verschlüsselungsschlüssel ist zu kurz.';
  if (key.includes('CHANGE_ME')) {
    return 'Der Verschlüsselungsschlüssel in der Konfiguration ist noch der Platzhalter.';
  }
  return null;
}

export function encryptSecret(plain: string, key: string): string {
  const problem = encryptionKeyError(key);
  if (problem) throw new Error(problem);
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', keyBytes(key), iv);
  const encrypted = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [
    PREFIX,
    iv.toString('base64url'),
    tag.toString('base64url'),
    encrypted.toString('base64url'),
  ].join('.');
}

export function decryptSecret(stored: string, key: string): string {
  const problem = encryptionKeyError(key);
  if (problem) throw new Error(problem);
  const parts = stored.split('.');
  if (parts.length !== 4 || parts[0] !== PREFIX) {
    throw new Error('Das gespeicherte Passwort lässt sich nicht lesen.');
  }
  const iv = Buffer.from(parts[1] ?? '', 'base64url');
  const tag = Buffer.from(parts[2] ?? '', 'base64url');
  const encrypted = Buffer.from(parts[3] ?? '', 'base64url');
  if (iv.length !== 12 || tag.length !== 16 || encrypted.length === 0) {
    throw new Error('Das gespeicherte Passwort lässt sich nicht lesen.');
  }
  const decipher = createDecipheriv('aes-256-gcm', keyBytes(key), iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(encrypted), decipher.final()]).toString('utf8');
}

function keyBytes(key: string): Buffer {
  return createHash('sha256').update(key, 'utf8').digest();
}
