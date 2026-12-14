import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { AdminModule } from './admin/admin.module';
import { SessionAuthGuard } from './auth/session-auth.guard';
import { CoreModule } from './core.module';
import { HealthController } from './health/health.controller';
import { UsersModule } from './users/users.module';

/**
 * Eine Composition Root. CoreModule stellt Konfiguration und Prisma einmal bereit.
 * Die Session schützt die API. Fachmodule kommen später dazu.
 */
@Module({
  imports: [CoreModule, AdminModule, UsersModule],
  controllers: [HealthController],
  providers: [
    {
      provide: APP_GUARD,
      useClass: SessionAuthGuard,
    },
  ],
})
export class AppModule {}
