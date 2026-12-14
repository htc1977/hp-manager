import {
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import {
  ADMINISTRATOR_ROLE,
  PASSWORD_RESET_NOTICE,
  type RoleItem,
  type UserListItem,
} from '@onex/shared';
import { Prisma } from '@prisma/client';
import { sessionControl } from '../auth/session.middleware';
import {
  hashPassword,
  hashResetToken,
  newResetToken,
  repeatedPasswordError,
  RESET_TOKEN_INVALID,
  resetExpiresAt,
  verifyPassword,
} from '../auth/password';
import { displayNameError, emailError, emailKeyOf, usernameError } from '../auth/user-rules';
import { withDatabase } from '../prisma/database';
import { SmtpMailer } from '../mail/smtp-mailer';
import { PrismaService } from '../prisma/prisma.service';
import type { ChangePasswordDto } from './dto/password.dto';
import type { CreateUserDto } from './dto/create-user.dto';
import type { UpdateUserDto } from './dto/update-user.dto';

const userInclude = { role: true } as const;

type UserRow = Prisma.UserGetPayload<{ include: typeof userInclude }>;

@Injectable()
export class UsersService {
  private readonly logger = new Logger(UsersService.name);
  sessions = sessionControl;

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(SmtpMailer) private readonly mail: SmtpMailer,
  ) {}

  list(): Promise<UserListItem[]> {
    return withDatabase(async () => {
      const rows = await this.prisma.user.findMany({
        include: userInclude,
        orderBy: { username: 'asc' },
      });
      return rows.map(toUserItem);
    });
  }

  roles(): Promise<RoleItem[]> {
    return withDatabase(async () => {
      const rows = await this.prisma.role.findMany({ orderBy: { label: 'asc' } });
      return rows.map((role) => ({ id: role.id, key: role.key, label: role.label }));
    });
  }

  create(input: CreateUserDto, actor: string): Promise<UserListItem> {
    return withDatabase(() =>
      this.prisma.$transaction(async (tx) => {
        const username = input.username.trim();
        const displayName = input.displayName.trim();
        const email = input.email.trim();
        const nameError =
          usernameError(username) ?? displayNameError(displayName) ?? emailError(email);
        const secretError = repeatedPasswordError(input.password, input.passwordRepeat);
        if (nameError) throw new UnprocessableEntityException(nameError);
        if (secretError) throw new UnprocessableEntityException(secretError);
        const role = await tx.role.findUnique({ where: { id: input.roleId } });
        if (!role) throw new UnprocessableEntityException('Diese Rolle gibt es nicht.');
        const emailKey = emailKeyOf(email);
        if (await tx.user.findUnique({ where: { username } })) {
          throw new UnprocessableEntityException('Dieser Benutzername ist schon vergeben.');
        }
        if (await tx.user.findUnique({ where: { emailKey } })) {
          throw new UnprocessableEntityException('Diese E-Mail-Adresse ist schon vergeben.');
        }
        const row = await tx.user.create({
          data: {
            username,
            displayName,
            email,
            emailKey,
            passwordHash: await hashPassword(input.password),
            roleId: role.id,
          },
          include: userInclude,
        });
        await tx.auditEvent.create({
          data: {
            actor,
            at: new Date(),
            entityType: 'user',
            entityId: String(row.id),
            before: Prisma.JsonNull,
            after: profileOf(row),
          },
        });
        return toUserItem(row);
      }),
    );
  }

  async update(id: number, input: UpdateUserDto, actor: string): Promise<UserListItem> {
    const updated = await withDatabase(() =>
      this.prisma.$transaction(async (tx) => {
        const current = await this.requireUser(tx, id);
        const displayName = input.displayName.trim();
        const email = input.email.trim();
        const nameError = displayNameError(displayName) ?? emailError(email);
        if (nameError) throw new UnprocessableEntityException(nameError);
        const role = await tx.role.findUnique({ where: { id: input.roleId } });
        if (!role) throw new UnprocessableEntityException('Diese Rolle gibt es nicht.');
        await this.keepLastAdministrator(tx, current, role.key);
        const emailKey = emailKeyOf(email);
        const taken = await tx.user.findUnique({ where: { emailKey } });
        if (taken && taken.id !== current.id) {
          throw new UnprocessableEntityException('Diese E-Mail-Adresse ist schon vergeben.');
        }
        const diff = profileDiff(current, { displayName, email, roleKey: role.key });
        if (!diff) return current;
        const row = await tx.user.update({
          where: { id },
          data: { displayName, email, emailKey, roleId: role.id },
          include: userInclude,
        });
        await tx.auditEvent.create({
          data: {
            actor,
            at: new Date(),
            entityType: 'user',
            entityId: String(id),
            before: diff.before,
            after: diff.after,
          },
        });
        return row;
      }),
    );
    this.sessions.updateUser(updated.id, {
      displayName: updated.displayName,
      role: updated.role.key,
    });
    return toUserItem(updated);
  }

  async remove(id: number, actor: string, actorId: number): Promise<void> {
    await withDatabase(() =>
      this.prisma.$transaction(async (tx) => {
        const current = await this.requireUser(tx, id);
        if (current.role.key === ADMINISTRATOR_ROLE) {
          const admins = await tx.user.count({ where: { role: { key: ADMINISTRATOR_ROLE } } });
          if (admins <= 1) {
            throw new UnprocessableEntityException(
              'Der letzte Administrator lässt sich nicht löschen.',
            );
          }
        }
        if (current.id === actorId) {
          throw new UnprocessableEntityException('Das eigene Konto lässt sich nicht löschen.');
        }
        await tx.passwordResetToken.deleteMany({ where: { userId: id } });
        await tx.user.delete({ where: { id } });
        await tx.auditEvent.create({
          data: {
            actor,
            at: new Date(),
            entityType: 'user',
            entityId: String(id),
            before: profileOf(current),
            after: Prisma.JsonNull,
          },
        });
      }),
    );
    this.sessions.endUserSessions(id);
  }

  async changePassword(
    userId: number,
    input: ChangePasswordDto,
    actor: string,
    sessionId: string,
  ): Promise<void> {
    await withDatabase(() =>
      this.prisma.$transaction(async (tx) => {
        const current = await tx.user.findUnique({ where: { id: userId } });
        if (!current) throw new NotFoundException('Benutzer nicht gefunden.');
        const secretError = repeatedPasswordError(input.password, input.passwordRepeat);
        if (secretError) throw new UnprocessableEntityException(secretError);
        const matches = await verifyPassword(input.currentPassword, current.passwordHash);
        if (!matches) {
          throw new UnprocessableEntityException('Das bisherige Passwort ist falsch.');
        }
        await this.replacePassword(tx, current.id, input.password, actor);
      }),
    );
    this.sessions.endUserSessions(userId, sessionId);
  }

  async requestReset(email: string, pageBase: string, now = new Date()): Promise<void> {
    const addressError = emailError(email);
    if (addressError || pageBase.length === 0) return;
    await withDatabase(async () => {
      const user = await this.prisma.user.findUnique({ where: { emailKey: emailKeyOf(email) } });
      if (!user || !user.email) return;
      const issued = newResetToken();
      const expiresAt = resetExpiresAt(now);
      await this.prisma.$transaction(async (tx) => {
        await tx.passwordResetToken.updateMany({
          where: { userId: user.id, usedAt: null },
          data: { usedAt: now },
        });
        await tx.passwordResetToken.create({
          data: {
            userId: user.id,
            tokenHash: issued.tokenHash,
            expiresAt,
            createdAt: now,
          },
        });
      });
      const url = `${pageBase}/passwort-zuruecksetzen?token=${encodeURIComponent(issued.token)}`;
      try {
        await this.mail.sendReset(user.email, url);
      } catch (error) {
        const message = error instanceof Error ? error.name : 'Versand';
        this.logger.error(`Passwort-Reset-Mail an ${user.email} fehlgeschlagen (${message}).`);
      }
    });
  }

  async confirmReset(
    token: string,
    password: string,
    passwordRepeat: string,
    now = new Date(),
  ): Promise<void> {
    const secretError = repeatedPasswordError(password, passwordRepeat);
    if (secretError) throw new UnprocessableEntityException(secretError);
    const userId = await withDatabase(() =>
      this.prisma.$transaction(async (tx) => {
        const row = await tx.passwordResetToken.findUnique({
          where: { tokenHash: hashResetToken(token) },
          include: { user: true },
        });
        if (!row || row.usedAt !== null || row.expiresAt.getTime() <= now.getTime()) {
          throw new UnprocessableEntityException(RESET_TOKEN_INVALID);
        }
        const consumed = await tx.passwordResetToken.updateMany({
          where: { id: row.id, usedAt: null, expiresAt: { gt: now } },
          data: { usedAt: now },
        });
        if (consumed.count !== 1) throw new UnprocessableEntityException(RESET_TOKEN_INVALID);
        await this.replacePassword(tx, row.userId, password, row.user.displayName);
        return row.userId;
      }),
    );
    this.sessions.endUserSessions(userId);
  }

  resetNotice(): string {
    return PASSWORD_RESET_NOTICE;
  }

  private async requireUser(tx: Prisma.TransactionClient, id: number): Promise<UserRow> {
    const current = await tx.user.findUnique({ where: { id }, include: userInclude });
    if (!current) throw new NotFoundException('Benutzer nicht gefunden.');
    return current;
  }

  private async keepLastAdministrator(
    tx: Prisma.TransactionClient,
    current: UserRow,
    nextRoleKey: string,
  ): Promise<void> {
    if (current.role.key !== ADMINISTRATOR_ROLE || nextRoleKey === ADMINISTRATOR_ROLE) return;
    const admins = await tx.user.count({ where: { role: { key: ADMINISTRATOR_ROLE } } });
    if (admins <= 1) {
      throw new UnprocessableEntityException('Der letzte Administrator behält diese Rolle.');
    }
  }

  private async replacePassword(
    tx: Prisma.TransactionClient,
    userId: number,
    password: string,
    actor: string,
  ): Promise<void> {
    const now = new Date();
    await tx.user.update({
      where: { id: userId },
      data: { passwordHash: await hashPassword(password) },
    });
    await tx.passwordResetToken.updateMany({
      where: { userId, usedAt: null },
      data: { usedAt: now },
    });
    await tx.auditEvent.create({
      data: {
        actor,
        at: now,
        entityType: 'user',
        entityId: String(userId),
        before: Prisma.JsonNull,
        after: { passwordChanged: true },
      },
    });
  }
}

function toUserItem(row: UserRow): UserListItem {
  return {
    id: row.id,
    username: row.username,
    displayName: row.displayName,
    email: row.email,
    role: { id: row.role.id, key: row.role.key, label: row.role.label },
  };
}

function profileOf(row: UserRow): Prisma.InputJsonObject {
  return {
    username: row.username,
    displayName: row.displayName,
    email: row.email,
    role: row.role.key,
  };
}

function profileDiff(
  row: UserRow,
  next: { displayName: string; email: string; roleKey: string },
): { before: Prisma.InputJsonObject; after: Prisma.InputJsonObject } | null {
  const before: Record<string, string | null> = {};
  const after: Record<string, string | null> = {};
  if (row.displayName !== next.displayName) {
    before.displayName = row.displayName;
    after.displayName = next.displayName;
  }
  if ((row.email ?? '') !== next.email) {
    before.email = row.email;
    after.email = next.email;
  }
  if (row.role.key !== next.roleKey) {
    before.role = row.role.key;
    after.role = next.roleKey;
  }
  if (Object.keys(after).length === 0) return null;
  return { before, after };
}
