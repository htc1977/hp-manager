import { Inject, Injectable, Logger, OnModuleInit } from '@nestjs/common';
import type { AppConfig } from '@onex/shared';
import { APP_CONFIG } from '../config/app-config';
import { PrismaService } from '../prisma/prisma.service';
import { importUsersIfEmpty } from './import-users';
import { ensureStaffRoles } from './user-rules';

@Injectable()
export class UserBootstrap implements OnModuleInit {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  async onModuleInit(): Promise<void> {
    if (!this.prisma.isReady) return;
    try {
      await ensureStaffRoles(this.prisma);
      const imported = await importUsersIfEmpty(this.prisma, this.config);
      if (imported > 0) {
        Logger.log(`${imported} Benutzer aus der Konfiguration übernommen.`, 'Bootstrap');
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Übernahme fehlgeschlagen';
      Logger.error(`Benutzer konnten nicht übernommen werden: ${message}`, 'Bootstrap');
    }
  }
}
