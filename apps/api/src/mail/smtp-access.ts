import { Inject, Injectable, UnprocessableEntityException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { AppConfig, SmtpSettingsView, SmtpSettingsWrite } from '@hp/shared';
import { APP_CONFIG } from '../config/app-config';
import { readPassword, resolvePassword, usableSecret } from '../crypto/stored-password';
import { withDatabase } from '../prisma/database';
import { PrismaService } from '../prisma/prisma.service';

export type SmtpConnection = {
  host: string;
  port: number;
  secure: boolean;
  requireTls: boolean;
  user: string;
  password: string;
  fromAddress: string;
  fromName: string;
};

@Injectable()
export class SmtpAccess {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  read(): Promise<SmtpSettingsView> {
    return withDatabase(async () => {
      const row = await this.prisma.smtpSettings.findUnique({ where: { singleton: 1 } });
      return toView(row);
    });
  }

  save(input: SmtpSettingsWrite, actor: string): Promise<SmtpSettingsView> {
    const host = requireText(input.host, 'Der Host', 255);
    const user = requireText(input.user, 'Der Benutzer', 255);
    const fromAddress = optionalMail(input.fromAddress);
    const fromName = optionalText(input.fromName, 200);
    if (!Number.isInteger(input.port) || input.port < 1 || input.port > 65535) {
      throw new UnprocessableEntityException('Der Port ist ungültig.');
    }
    const tls = tlsForPort(input.port, input.secure, input.requireTls);
    return withDatabase(async () => {
      const current = await this.prisma.smtpSettings.findUnique({ where: { singleton: 1 } });
      const password = resolvePassword(
        input.password,
        current?.passwordCipher ?? null,
        this.config.secrets.encryptionKey,
        true,
      );
      const data = {
        host,
        port: input.port,
        secure: tls.secure,
        requireTls: tls.requireTls,
        username: user,
        passwordCipher: password,
        fromAddress,
        fromName,
      };
      const row = await this.prisma.$transaction(async (tx) => {
        const saved = await tx.smtpSettings.upsert({
          where: { singleton: 1 },
          update: data,
          create: { singleton: 1, ...data },
        });
        await tx.auditEvent.create({
          data: {
            actor,
            at: new Date(),
            entityType: 'smtp_settings',
            entityId: '1',
            before: current ? publicSnapshot(current) : Prisma.DbNull,
            after: {
              ...publicSnapshot(saved),
              passwordChanged: input.password?.trim() ? true : !current,
            },
          },
        });
        return saved;
      });
      return toView(row);
    });
  }

  setSecure(secure: boolean, actor: string): Promise<SmtpSettingsView> {
    return withDatabase(async () => {
      const current = await this.prisma.smtpSettings.findUnique({ where: { singleton: 1 } });
      if (!current) {
        throw new UnprocessableEntityException('Der SMTP-Zugang ist noch nicht eingerichtet.');
      }
      if (current.secure === secure) return toView(current);
      const saved = await this.prisma.$transaction(async (tx) => {
        const row = await tx.smtpSettings.update({
          where: { singleton: 1 },
          data: { secure },
        });
        await tx.auditEvent.create({
          data: {
            actor,
            at: new Date(),
            entityType: 'smtp_settings',
            entityId: '1',
            before: { secure: current.secure },
            after: { secure },
          },
        });
        return row;
      });
      return toView(saved);
    });
  }

  async requireConnection(): Promise<SmtpConnection> {
    const row = await this.prisma.smtpSettings.findUnique({ where: { singleton: 1 } });
    if (!row || !usableSecret(row.host) || !usableSecret(row.username)) {
      throw new Error('Der SMTP-Zugang ist nicht eingerichtet.');
    }
    const password = readPassword(row.passwordCipher, this.config.secrets.encryptionKey);
    if (!password) {
      const problem =
        row.passwordCipher.trim().length > 0
          ? 'Das SMTP-Passwort lässt sich nicht lesen.'
          : 'Der SMTP-Zugang ist nicht eingerichtet.';
      throw new Error(problem);
    }
    const fromAddress = usableSecret(row.fromAddress)
      ? row.fromAddress.trim()
      : row.username.trim();
    return {
      host: row.host.trim(),
      port: row.port,
      secure: row.port === 465 ? true : row.secure,
      requireTls: row.requireTls,
      user: row.username.trim(),
      password,
      fromAddress,
      fromName: row.fromName.trim(),
    };
  }
}

function toView(
  row: {
    host: string;
    port: number;
    secure: boolean;
    requireTls: boolean;
    username: string;
    passwordCipher: string;
    fromAddress: string;
    fromName: string;
  } | null,
): SmtpSettingsView {
  if (!row) {
    return {
      host: '',
      port: 587,
      secure: false,
      requireTls: true,
      user: '',
      fromAddress: '',
      fromName: '',
      passwordSet: false,
    };
  }
  return {
    host: row.host,
    port: row.port,
    secure: row.secure,
    requireTls: row.requireTls,
    user: row.username,
    fromAddress: row.fromAddress,
    fromName: row.fromName,
    passwordSet: row.passwordCipher.trim().length > 0,
  };
}

function tlsForPort(
  port: number,
  secure: boolean,
  requireTls: boolean | undefined,
): { secure: boolean; requireTls: boolean } {
  if (port === 465) return { secure: true, requireTls: false };
  if (port === 25 || port === 587) {
    return { secure: false, requireTls: requireTls ?? true };
  }
  return { secure, requireTls: requireTls ?? false };
}

function publicSnapshot(row: {
  host: string;
  port: number;
  secure: boolean;
  requireTls: boolean;
  username: string;
  fromAddress: string;
  fromName: string;
  passwordCipher: string;
}): Prisma.InputJsonObject {
  return {
    host: row.host,
    port: row.port,
    secure: row.secure,
    requireTls: row.requireTls,
    user: row.username,
    fromAddress: row.fromAddress,
    fromName: row.fromName,
    passwordSet: row.passwordCipher.trim().length > 0,
  };
}

function requireText(value: string, label: string, max: number): string {
  const text = value.trim();
  if (text.length === 0 || text.length > max || !usableSecret(text)) {
    throw new UnprocessableEntityException(`${label} ist ungültig.`);
  }
  return text;
}

function optionalText(value: string, max: number): string {
  const text = value.trim();
  if (text.length > max) throw new UnprocessableEntityException('Der Absendername ist zu lang.');
  return text;
}

function optionalMail(value: string): string {
  const text = value.trim();
  if (text.length === 0) return '';
  if (text.length > 255 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text)) {
    throw new UnprocessableEntityException('Die Absenderadresse ist ungültig.');
  }
  return text;
}
