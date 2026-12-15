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
import type {
  AppConfig,
  PortalAnamnesis,
  PortalAnamnesisItem,
  PortalAppointment,
  PortalDocument,
  PortalInvoice,
  PortalPrincipal,
} from '@hp/shared';
import type { Request, Response } from 'express';
import { AnamnesisService } from '../anamnesis/anamnesis.service';
import { Public } from '../auth/public.decorator';
import { clearSessionCookie } from '../auth/session.middleware';
import { resetPageBase } from '../auth/user-rules';
import { APP_CONFIG } from '../config/app-config';
import { parseDto } from '../http/parse-dto';
import { ResetConfirmDto, ResetRequestDto } from '../users/dto/password.dto';
import { PortalAnswersDto, PortalLoginDto, PortalRegisterDto } from './dto/portal.dto';
import { PortalAccountService } from './portal-account.service';
import { PortalContentService } from './portal-content.service';
import { Portal } from './portal.decorator';

const anamnesisId = new ParseIntPipe({
  exceptionFactory: () => new BadRequestException('Die Anamnese-Id ist ungültig.'),
});

const recordId = new ParseIntPipe({
  exceptionFactory: () => new BadRequestException('Die Id ist ungültig.'),
});

@Controller('portal')
@Portal()
export class PortalController {
  constructor(
    @Inject(AnamnesisService) private readonly anamnesis: AnamnesisService,
    @Inject(PortalAccountService) private readonly accounts: PortalAccountService,
    @Inject(PortalContentService) private readonly content: PortalContentService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  @Public()
  @Post('login')
  @HttpCode(200)
  async login(@Body() body: unknown, @Req() request: Request): Promise<PortalPrincipal> {
    const parsed = await parseDto(PortalLoginDto, body);
    const principal = await this.principalFrom(parsed);
    await regenerateSession(request);
    request.session.portal = principal;
    return principal;
  }

  @Public()
  @Post('register')
  @HttpCode(204)
  async register(@Body() body: unknown): Promise<void> {
    const parsed = await parseDto(PortalRegisterDto, body);
    await this.accounts.register(parsed.token, parsed.password, parsed.passwordRepeat);
  }

  @Public()
  @Post('password-reset')
  @HttpCode(200)
  async requestReset(@Body() body: unknown, @Req() request: Request): Promise<{ message: string }> {
    const parsed = await parseDto(ResetRequestDto, body);
    await this.accounts.requestReset(parsed.email, pageBase(request, this.config));
    return { message: this.accounts.resetNotice() };
  }

  @Public()
  @Post('password-reset/confirm')
  @HttpCode(204)
  async confirmReset(@Body() body: unknown): Promise<void> {
    const parsed = await parseDto(ResetConfirmDto, body);
    await this.accounts.confirmReset(parsed.token, parsed.password, parsed.passwordRepeat);
  }

  @Get('appointments')
  appointments(@Req() request: Request): Promise<PortalAppointment[]> {
    return this.content.appointments(principalOf(request).patientId);
  }

  @Get('invoices')
  invoices(@Req() request: Request): Promise<PortalInvoice[]> {
    return this.content.invoices(principalOf(request).patientId);
  }

  @Get('invoices/:id/pdf')
  invoicePdf(@Param('id', recordId) id: number, @Req() request: Request) {
    return this.content.invoicePdf(principalOf(request).patientId, id);
  }

  @Get('documents')
  documents(@Req() request: Request): Promise<PortalDocument[]> {
    return this.content.documents(principalOf(request).patientId);
  }

  @Get('documents/:id/file')
  documentFile(@Param('id', recordId) id: number, @Req() request: Request) {
    return this.content.documentFile(principalOf(request).patientId, id);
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

  private async principalFrom(parsed: PortalLoginDto): Promise<PortalPrincipal> {
    if (parsed.token && parsed.token.length > 0) {
      return this.anamnesis.redeemPortalLink(parsed.token);
    }
    if (parsed.email && parsed.password) {
      return this.accounts.login(parsed.email, parsed.password);
    }
    throw new UnauthorizedException('Anmeldung fehlgeschlagen.');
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

function pageBase(request: Request, config: AppConfig): string {
  if (config.app.publicUrl) return config.app.publicUrl;
  const forwarded = request.get('x-forwarded-proto')?.split(',')[0]?.trim();
  return resetPageBase({
    origin: request.get('origin'),
    protocol: forwarded || request.protocol,
    host: request.get('host'),
  });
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
