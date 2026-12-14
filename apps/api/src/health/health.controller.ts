import { Controller, Get, Inject } from '@nestjs/common';
import { SERVICE_NAME, type AppConfig, type HealthResponse } from '@onex/shared';
import { Public } from '../auth/public.decorator';
import { APP_CONFIG } from '../config/app-config';

@Public()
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
