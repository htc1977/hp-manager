import { UnprocessableEntityException } from '@nestjs/common';
import { decryptSecret, encryptSecret, encryptionKeyError } from './secret-box';

const PLACEHOLDER = 'CHANGE_ME';

/** Leeres neues Passwort behält den Chiffretext. Sonst wird neu verschlüsselt. */
export function resolvePassword(
  incoming: string | null,
  stored: string | null,
  key: string,
  requiredWhenMissing: boolean,
): string {
  const next = incoming?.trim() ?? '';
  if (next.length > 0) {
    if (next === PLACEHOLDER) {
      throw new UnprocessableEntityException('CHANGE_ME ist kein zulässiges Passwort.');
    }
    const problem = encryptionKeyError(key);
    if (problem) throw new UnprocessableEntityException(problem);
    return encryptSecret(next, key);
  }
  if (stored && stored.trim().length > 0) return stored;
  if (requiredWhenMissing) throw new UnprocessableEntityException('Das Passwort fehlt.');
  return '';
}

export function readPassword(stored: string, key: string): string | null {
  if (stored.trim().length === 0) return null;
  try {
    const plain = decryptSecret(stored, key);
    return usableSecret(plain) ? plain : null;
  } catch {
    return null;
  }
}

export function usableSecret(value: string): boolean {
  const trimmed = value.trim();
  return trimmed.length > 0 && trimmed !== PLACEHOLDER;
}
