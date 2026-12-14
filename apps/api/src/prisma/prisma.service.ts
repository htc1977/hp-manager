import { Inject, Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import type { AppConfig } from '@onex/shared';
import { APP_CONFIG } from '../config/app-config';
import { databaseUrl, redactSecrets } from './database-url';

/**
 * Verbindung aus /config/config.yaml, nicht aus DATABASE_URL.
 * Ein fehlender Server beendet den Prozess nicht: /api/health bleibt erreichbar.
 */
@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PrismaService.name);
  private readonly password: string;
  private ready = false;

  constructor(@Inject(APP_CONFIG) config: AppConfig) {
    super({ datasourceUrl: databaseUrl(config.database) });
    this.password = config.database.password;
  }

  get isReady(): boolean {
    return this.ready;
  }

  async onModuleInit(): Promise<void> {
    try {
      await this.$connect();
      this.ready = true;
    } catch (error) {
      this.ready = false;
      const message = error instanceof Error ? error.message : 'Verbindung fehlgeschlagen';
      this.logger.error(`Datenbank nicht erreichbar: ${redactSecrets(message, [this.password])}`);
    }
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect().catch(() => undefined);
  }
}
