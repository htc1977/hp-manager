import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Req,
  Res,
  UnauthorizedException,
  BadRequestException,
} from '@nestjs/common';
import type { AppConfig, PortalAnamnesis, PortalAnamnesisItem, PortalPrincipal } from '@hp/shared';
import type { Request, Response } from 'express';
import { AnamnesisService } from '../anamnesis/anamnesis.service';
import { Public } from '../auth/public.decorator';
import { clearSessionCookie } from '../auth/session.middleware';
import { APP_CONFIG } from '../config/app-config';
import { parseDto } from '../http/parse-dto';
import { PortalAnswersDto, PortalLoginDto } from './dto/portal.dto';
import { Portal } from './portal.decorator';

const anamnesisId = new ParseIntPipe({
  exceptionFactory: () => new BadRequestException('Die Anamnese-Id ist ungültig.'),
});

@Controller('portal')
@Portal()
export class PortalController {
  constructor(
    @Inject(AnamnesisService) private readonly anamnesis: AnamnesisService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  @Public()
  @Post('login')
  @HttpCode(200)
  async login(@Body() body: unknown, @Req() request: Request): Promise<PortalPrincipal> {
    const parsed = await parseDto(PortalLoginDto, body);
    const principal = await this.anamnesis.redeemPortalLink(parsed.token);
    await regenerateSession(request);
    request.session.portal = principal;
    return principal;
  }

  @Post('logout')
  @HttpCode(204)
  async logout(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    await destroySession(request);
    clearSessionCookie(response, this.config.auth.cookieSecure);
  }

  @Get('me')
  me(@Req() request: Request): PortalPrincipal {
    const portal = request.session.portal;
    if (!portal) throw new UnauthorizedException();
    return portal;
  }

  @Get('anamneses')
  list(@Req() request: Request): Promise<PortalAnamnesisItem[]> {
    return this.anamnesis.listPortal(principalOf(request).patientId);
  }

  @Get('anamneses/:id')
  read(@Param('id', anamnesisId) id: number, @Req() request: Request): Promise<PortalAnamnesis> {
    return this.anamnesis.readPortal(principalOf(request).patientId, id);
  }

  @Patch('anamneses/:id')
  save(
    @Param('id', anamnesisId) id: number,
    @Body() body: unknown,
    @Req() request: Request,
  ): Promise<PortalAnamnesis> {
    return this.saveAnswers(request, id, body);
  }

  @Post('anamneses/:id/finish')
  @HttpCode(200)
  async finish(
    @Param('id', anamnesisId) id: number,
    @Body() body: unknown,
    @Req() request: Request,
  ): Promise<PortalAnamnesisItem> {
    const parsed = await parseDto(PortalAnswersDto, body);
    return this.anamnesis.finishPortal(principalOf(request).patientId, id, parsed.answers);
  }

  private async saveAnswers(request: Request, id: number, body: unknown): Promise<PortalAnamnesis> {
    const parsed = await parseDto(PortalAnswersDto, body);
    return this.anamnesis.savePortalAnswers(principalOf(request).patientId, id, parsed.answers);
  }
}

function principalOf(request: Request): PortalPrincipal {
  const portal = request.session.portal;
  if (!portal) throw new UnauthorizedException();
  return portal;
}

function regenerateSession(request: Request): Promise<void> {
  return new Promise((resolve, reject) => {
    request.session.regenerate((error) => {
      if (error) reject(error);
      else resolve();
    });
  });
}

function destroySession(request: Request): Promise<void> {
  return new Promise((resolve, reject) => {
    request.session.destroy((error) => {
      if (error) reject(error);
      else resolve();
    });
  });
}
