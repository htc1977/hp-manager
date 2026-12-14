import { Controller, Get, Inject } from '@nestjs/common';
import { SERVICE_NAME, type AppConfig, type HealthResponse } from '@onex/shared';
import { APP_CONFIG } from '../config/app-config';

/**
 * GET /api/health. Ohne Anmeldung und ohne Datenbankabfrage.
 * Bleibt öffentlich, wenn später ein Session-Guard die übrige API schützt.
 */
@Controller()
export class HealthController {
  constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {}

  @Get('health')
  health(): HealthResponse {
    return {
      status: 'ok',
      service: SERVICE_NAME,
      timezone: this.config.app.timezone,
    };
  }
}
