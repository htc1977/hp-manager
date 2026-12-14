import { Body, Controller, Get, Inject, Patch, Put, Req } from '@nestjs/common';
import type { MailDebugSettings, SmtpSettingsView } from '@onex/shared';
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
}
