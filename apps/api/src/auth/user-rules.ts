import { STAFF_ROLES } from '@hp/shared';
import type { PrismaClient } from '@prisma/client';
import { PLACEHOLDER_PASSWORD } from './password';

export const USERNAME_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;

export function usernameError(username: string): string | null {
  if (!USERNAME_PATTERN.test(username)) {
    return 'Der Benutzername besteht aus Buchstaben, Ziffern, Punkt, Unterstrich oder Bindestrich und enthält kein Leerzeichen.';
  }
  return null;
}

export function displayNameError(displayName: string): string | null {
  const value = displayName.trim();
  if (value.length === 0 || value.length > 200) return 'Der Anzeigename fehlt.';
  return null;
}

export function emailError(email: string): string | null {
  const value = email.trim();
  if (value.length > 255 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
    return 'Die E-Mail-Adresse ist ungültig.';
  }
  return null;
}

export function emailKeyOf(email: string): string {
  return email.trim().toLowerCase();
}

export type ImportableAccount = {
  username: string;
  displayName: string;
  password: string;
  email: string | null;
};

type ConfigAccount = {
  username: string;
  displayName: string;
  password: string;
  email?: string;
};

/** Konten aus auth.users, die der Start einmal übernehmen darf. CHANGE_ME fällt weg. */
export function importableAccounts(users: ConfigAccount[]): ImportableAccount[] {
  const seen = new Set<string>();
  const result: ImportableAccount[] = [];
  for (const user of users) {
    const username = user.username.trim();
    if (!USERNAME_PATTERN.test(username) || seen.has(username)) continue;
    if (user.password.trim() === '' || user.password === PLACEHOLDER_PASSWORD) continue;
    seen.add(username);
    const displayName = user.displayName.trim().slice(0, 200) || username;
    const email = user.email?.trim() ?? '';
    result.push({
      username,
      displayName,
      password: user.password,
      email: email.length > 0 && !emailError(email) ? email : null,
    });
  }
  return result;
}

export function resetPageBase(input: {
  origin?: string | null;
  protocol?: string | null;
  host?: string | null;
}): string {
  const origin = input.origin?.trim() ?? '';
  if (/^https?:\/\/[^/\s]+(?::\d+)?$/i.test(origin)) {
    return origin.replace(/\/$/, '');
  }
  const protocol = input.protocol === 'https' ? 'https' : 'http';
  const host = input.host?.trim() ?? '';
  if (host.length === 0 || /[\s/]/.test(host)) return '';
  return `${protocol}://${host}`;
}

/** Öffentliche Adresse aus der Konfiguration, sonst die Adresse des Aufrufs. */
export function mailPageBase(input: {
  publicUrl?: string | null;
  origin?: string | null;
  protocol?: string | null;
  host?: string | null;
}): string {
  const configured = input.publicUrl?.trim().replace(/\/+$/, '') ?? '';
  if (configured) return configured;
  return resetPageBase(input);
}

type RoleStore = {
  role: {
    upsert(args: {
      where: { key: string };
      update: { label: string };
      create: { key: string; label: string };
    }): Promise<unknown>;
  };
};

/** Legt die drei Staff-Rollen an. Vorhandene Schlüssel behalten ihre Id, das Label wird nachgezogen. */
export async function ensureStaffRoles(prisma: RoleStore | PrismaClient): Promise<void> {
  for (const role of STAFF_ROLES) {
    await prisma.role.upsert({
      where: { key: role.key },
      update: { label: role.label },
      create: { key: role.key, label: role.label },
    });
  }
}
