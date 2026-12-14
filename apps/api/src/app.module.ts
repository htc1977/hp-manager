import { Module } from '@nestjs/common';
import { CoreModule } from './core.module';
import { HealthController } from './health/health.controller';

/**
 * Composition Root des Grundgerüsts. CoreModule stellt Konfiguration und Prisma bereit.
 * Fachmodule folgen. Der Health-Endpoint bleibt ohne Anmeldung.
 */
@Module({
  imports: [CoreModule],
  controllers: [HealthController],
})
export class AppModule {}
