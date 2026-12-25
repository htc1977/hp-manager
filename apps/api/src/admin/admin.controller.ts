import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Patch,
  Post,
  Put,
  Req,
  UnprocessableEntityException,
} from '@nestjs/common';
import type { MailDebugSettings, SmtpSettingsView, SmtpTestResult } from '@hp/shared';
import { SmtpMailer } from '../mail/smtp-mailer';
import { smtpFailureText } from '../mail/smtp-errors';
import type { Request } from 'express';
import { actorFrom } from '../audit/actor';
import { SmtpAccess } from '../mail/smtp-access';
import { parseDto } from '../http/parse-dto';
import { requireAdministrator } from '../users/access';
import { MailDebugDto, SmtpSecureDto, SmtpSettingsDto } from './dto/settings.dto';
import { MailDebugService } from './mail-debug.service';

@Controller('admin')
export class AdminController {
  constructor(
    @Inject(MailDebugService) private readonly mailDebug: MailDebugService,
    @Inject(SmtpAccess) private readonly smtp: SmtpAccess,
    @Inject(SmtpMailer) private readonly mailer: SmtpMailer,
  ) {}

  @Get('mail-debug')
  mailDebugRead(@Req() request: Request): Promise<MailDebugSettings> {
    requireAdministrator(request);
    return this.mailDebug.read();
  }

  @Put('mail-debug')
  async mailDebugSave(@Body() body: unknown, @Req() request: Request): Promise<MailDebugSettings> {
    requireAdministrator(request);
    const parsed = await parseDto(MailDebugDto, body);
    return this.mailDebug.save(parsed.enabled, actorFrom(request));
  }

  @Get('smtp')
  smtpRead(@Req() request: Request): Promise<SmtpSettingsView> {
    requireAdministrator(request);
    return this.smtp.read();
  }

  @Put('smtp')
  async smtpSave(@Body() body: unknown, @Req() request: Request): Promise<SmtpSettingsView> {
    requireAdministrator(request);
    const parsed = await parseDto(SmtpSettingsDto, body);
    return this.smtp.save(
      {
        host: parsed.host,
        port: parsed.port,
        secure: parsed.secure,
        requireTls: parsed.requireTls,
        user: parsed.user,
        password: parsed.password ?? null,
        fromAddress: parsed.fromAddress,
        fromName: parsed.fromName,
      },
      actorFrom(request),
    );
  }

  @Patch('smtp/secure')
  async smtpSecure(@Body() body: unknown, @Req() request: Request): Promise<SmtpSettingsView> {
    requireAdministrator(request);
    const parsed = await parseDto(SmtpSecureDto, body);
    return this.smtp.setSecure(parsed.secure, actorFrom(request));
  }

  @Post('smtp/test')
  @HttpCode(HttpStatus.OK)
  async smtpTest(@Req() request: Request): Promise<SmtpTestResult> {
    requireAdministrator(request);
    try {
      await this.mailer.verifyConnection();
    } catch (error) {
      throw new UnprocessableEntityException(smtpFailureText(error));
    }
    return { ok: true };
  }

  @Post('smtp/test-mail')
  @HttpCode(HttpStatus.OK)
  async smtpTestMail(@Req() request: Request): Promise<SmtpTestResult> {
    requireAdministrator(request);
    const settings = await this.smtp.read();
    const to = settings.fromAddress.trim() || settings.user.trim();
    if (!to) {
      throw new UnprocessableEntityException('Die Absenderadresse fehlt.');
    }
    try {
      await this.mailer.sendTest(to);
    } catch (error) {
      throw new UnprocessableEntityException(smtpFailureText(error));
    }
    return { ok: true };
  }
}
