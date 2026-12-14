import { Inject, Injectable } from '@nestjs/common';
import type { MailDebugSettings } from '@onex/shared';
import { Prisma } from '@prisma/client';
import { withDatabase } from '../prisma/database';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class MailDebugService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  read(): Promise<MailDebugSettings> {
    return withDatabase(async () => {
      const row = await this.prisma.mailDebugSettings.findUnique({ where: { singleton: 1 } });
      return { enabled: row?.enabled ?? false };
    });
  }

  save(enabled: boolean, actor: string): Promise<MailDebugSettings> {
    return withDatabase(async () => {
      const current = await this.prisma.mailDebugSettings.findUnique({ where: { singleton: 1 } });
      if (current?.enabled === enabled) return { enabled };
      await this.prisma.$transaction(async (tx) => {
        await tx.mailDebugSettings.upsert({
          where: { singleton: 1 },
          update: { enabled },
          create: { singleton: 1, enabled },
        });
        await tx.auditEvent.create({
          data: {
            actor,
            at: new Date(),
            entityType: 'mail_debug_settings',
            entityId: '1',
            before: current ? { enabled: current.enabled } : Prisma.JsonNull,
            after: { enabled },
          },
        });
      });
      return { enabled };
    });
  }
}
