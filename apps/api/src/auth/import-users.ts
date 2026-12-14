import { ADMINISTRATOR_ROLE, type AppConfig } from '@onex/shared';
import { Prisma } from '@prisma/client';
import type { PrismaService } from '../prisma/prisma.service';
import { hashPassword } from './password';
import { emailKeyOf, importableAccounts } from './user-rules';

/** Übernimmt auth.users genau einmal, solange die Tabelle leer ist. */
export async function importUsersIfEmpty(
  prisma: PrismaService,
  config: AppConfig,
): Promise<number> {
  const existing = await prisma.user.count();
  if (existing > 0) return 0;
  const role = await prisma.role.findUnique({ where: { key: ADMINISTRATOR_ROLE } });
  if (!role) return 0;
  let imported = 0;
  for (const account of importableAccounts(config.auth.users)) {
    try {
      await prisma.user.create({
        data: {
          username: account.username,
          displayName: account.displayName,
          email: account.email,
          emailKey: account.email ? emailKeyOf(account.email) : null,
          passwordHash: await hashPassword(account.password),
          roleId: role.id,
        },
      });
      imported += 1;
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        continue;
      }
      throw error;
    }
  }
  return imported;
}
