import { Logger } from '@nestjs/common';
import { ADMINISTRATOR_ROLE, type AppConfig, type AuthUser } from '@onex/shared';
import type { PrismaService } from '../prisma/prisma.service';
import { verifyPassword } from './password';

export const PLACEHOLDER_MARK = 'CHANGE_ME';

export function loginEnabled(config: AppConfig): boolean {
  return !config.auth.sessionSecret.includes(PLACEHOLDER_MARK);
}

/**
 * Prüft Benutzername und Passwort gegen die Datenbank.
 * Ein Session-Geheimnis mit CHANGE_ME und eine nicht erreichbare Datenbank melden niemanden an.
 */
export async function authenticateUser(
  prisma: PrismaService,
  config: AppConfig,
  username: string,
  password: string,
): Promise<AuthUser | null> {
  if (!loginEnabled(config) || !prisma.isReady) return null;
  const normalized = username.trim();
  if (normalized.length === 0) return null;
  try {
    const user = await prisma.user.findUnique({
      where: { username: normalized },
      include: { role: true },
    });
    if (!user) return null;
    const matches = await verifyPassword(password, user.passwordHash);
    if (!matches) return null;
    return {
      id: user.id,
      username: user.username,
      displayName: user.displayName,
      role: user.role.key || ADMINISTRATOR_ROLE,
    };
  } catch {
    Logger.warn('Anmeldung nicht möglich, die Datenbank antwortet nicht.', 'Auth');
    return null;
  }
}
