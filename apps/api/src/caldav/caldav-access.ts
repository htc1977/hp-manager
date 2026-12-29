import { Inject, Injectable, UnprocessableEntityException } from '@nestjs/common';
import {
  CALDAV_LOOKBACK_DAYS,
  type AppConfig,
  type CaldavLookbackDays,
  type CaldavSettingsView,
  type CaldavSettingsWrite,
} from '@hp/shared';
import { Prisma } from '@prisma/client';
import { APP_CONFIG } from '../config/app-config';
import { readPassword, resolvePassword, usableSecret } from '../crypto/stored-password';
import { withDatabase } from '../prisma/database';
import { PrismaService } from '../prisma/prisma.service';
import type { CaldavConnection } from './caldav-client';

export class CaldavNotConfigured extends Error {
  constructor() {
    super('Der CalDAV-Zugang ist nicht eingerichtet.');
    this.name = 'CaldavNotConfigured';
  }
}

@Injectable()
export class CaldavAccess {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  read(): Promise<CaldavSettingsView> {
    return withDatabase(async () => {
      const row = await this.prisma.caldavSettings.findUnique({ where: { singleton: 1 } });
      return toView(row);
    });
  }

  save(input: CaldavSettingsWrite, actor: string): Promise<CaldavSettingsView> {
    const calendarUrl = calendarUrlOf(input.calendarUrl);
    const username = requireText(input.username, 'Der Benutzer', 255);
    return withDatabase(async () => {
      const current = await this.prisma.caldavSettings.findUnique({ where: { singleton: 1 } });
      const passwordCipher = resolvePassword(
        input.password,
        current?.passwordCipher ?? null,
        this.config.secrets.encryptionKey,
        true,
      );
      const lookbackDays = lookbackOf(input.lookbackDays ?? current?.lookbackDays ?? 30);
      const data = { calendarUrl, username, passwordCipher, lookbackDays };
      const row = await this.prisma.$transaction(async (tx) => {
        const saved = await tx.caldavSettings.upsert({
          where: { singleton: 1 },
          update: data,
          create: { singleton: 1, ...data },
        });
        await tx.auditEvent.create({
          data: {
            actor,
            at: new Date(),
            entityType: 'caldav_settings',
            entityId: '1',
            before: current ? publicSnapshot(current) : Prisma.DbNull,
            after: {
              ...publicSnapshot(saved),
              lookbackDays: String(saved.lookbackDays),
              passwordChanged: Boolean(input.password?.trim()) || !current,
            },
          },
        });
        return saved;
      });
      return toView(row);
    });
  }

  async lookbackDays(): Promise<number> {
    const row = await this.prisma.caldavSettings.findUnique({ where: { singleton: 1 } });
    return lookbackOf(row?.lookbackDays ?? 30);
  }

  async requireConnection(): Promise<CaldavConnection> {
    const row = await this.prisma.caldavSettings.findUnique({ where: { singleton: 1 } });
    if (!row || !usableSecret(row.calendarUrl) || !usableSecret(row.username)) {
      throw new CaldavNotConfigured();
    }
    const password = readPassword(row.passwordCipher, this.config.secrets.encryptionKey);
    if (!password) {
      throw new Error(
        row.passwordCipher.trim().length > 0
          ? 'Das CalDAV-Passwort lässt sich nicht lesen.'
          : 'Der CalDAV-Zugang ist nicht eingerichtet.',
      );
    }
    return {
      calendarUrl: row.calendarUrl.trim(),
      username: row.username.trim(),
      password,
    };
  }
}

function toView(
  row: {
    calendarUrl: string;
    username: string;
    passwordCipher: string;
    lookbackDays: number;
    lastImportAt: Date | null;
  } | null,
): CaldavSettingsView {
  if (!row) {
    return {
      calendarUrl: '',
      username: '',
      passwordSet: false,
      lookbackDays: 30,
      lastImportAt: null,
    };
  }
  return {
    calendarUrl: row.calendarUrl,
    username: row.username,
    passwordSet: row.passwordCipher.trim().length > 0,
    lookbackDays: lookbackOf(row.lookbackDays),
    lastImportAt: row.lastImportAt?.toISOString() ?? null,
  };
}

function publicSnapshot(row: {
  calendarUrl: string;
  username: string;
  lookbackDays?: number;
}): Record<string, string> {
  return {
    calendarUrl: row.calendarUrl,
    username: row.username,
    lookbackDays: String(row.lookbackDays ?? 30),
  };
}

function lookbackOf(value: number): CaldavLookbackDays {
  return (CALDAV_LOOKBACK_DAYS as readonly number[]).includes(value)
    ? (value as CaldavLookbackDays)
    : 30;
}

function calendarUrlOf(value: string): string {
  const trimmed = value.trim();
  if (trimmed.length === 0 || trimmed.length > 500) {
    throw new UnprocessableEntityException('Die Kalenderadresse ist ungültig.');
  }
  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    throw new UnprocessableEntityException('Die Kalenderadresse ist ungültig.');
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    throw new UnprocessableEntityException('Die Kalenderadresse ist ungültig.');
  }
  return trimmed;
}

function requireText(value: string, label: string, max: number): string {
  const trimmed = value.trim();
  if (trimmed.length === 0) throw new UnprocessableEntityException(`${label} fehlt.`);
  if (trimmed.length > max) throw new UnprocessableEntityException(`${label} ist zu lang.`);
  return trimmed;
}
