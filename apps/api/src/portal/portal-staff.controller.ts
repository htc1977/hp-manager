import {
  BadRequestException,
  Controller,
  Get,
  HttpCode,
  Inject,
  Param,
  ParseIntPipe,
  Post,
  Req,
} from '@nestjs/common';
import type { AppConfig, PortalAccountStatus } from '@hp/shared';
import type { Request } from 'express';
import { actorFrom } from '../audit/actor';
import { resetPageBase } from '../auth/user-rules';
import { APP_CONFIG } from '../config/app-config';
import { PortalAccountService } from './portal-account.service';

const patientId = new ParseIntPipe({
  exceptionFactory: () => new BadRequestException('Die Patienten-Id ist ungültig.'),
});

@Controller()
export class PortalStaffController {
  constructor(
    @Inject(PortalAccountService) private readonly accounts: PortalAccountService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  @Get('patients/:id/portal-account')
  status(@Param('id', patientId) id: number): Promise<PortalAccountStatus> {
    return this.accounts.status(id);
  }

  @Post('patients/:id/portal-invite')
  @HttpCode(200)
  invite(
    @Param('id', patientId) id: number,
    @Req() request: Request,
  ): Promise<PortalAccountStatus> {
    return this.accounts.invite(id, pageBase(request, this.config), actorFrom(request));
  }
}

function pageBase(request: Request, config: AppConfig): string {
  if (config.app.publicUrl) return config.app.publicUrl;
  const forwarded = request.get('x-forwarded-proto')?.split(',')[0]?.trim();
  return resetPageBase({
    origin: request.get('origin'),
    protocol: forwarded || request.protocol,
    host: request.get('host'),
  });
}
