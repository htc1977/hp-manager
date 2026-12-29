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
import type {
  CaldavJobOverview,
  CaldavJobView,
  CaldavSettingsView,
  CaldavTestResult,
  SyncRunView,
} from '@hp/shared';
import type { Request } from 'express';
import { actorFrom } from '../audit/actor';
import { parseDto } from '../http/parse-dto';
import { requireAdministrator } from '../users/access';
import { CaldavAccess } from './caldav-access';
import { CaldavClient } from './caldav-client';
import { CaldavJobDto, CaldavSettingsDto } from './dto/caldav-settings.dto';
import { failureText } from './job-summary';
import { AppointmentSyncService } from './sync.service';

@Controller('admin/caldav')
export class CaldavAdminController {
  constructor(
    @Inject(CaldavAccess) private readonly access: CaldavAccess,
    @Inject(CaldavClient) private readonly client: CaldavClient,
    @Inject(AppointmentSyncService) private readonly sync: AppointmentSyncService,
  ) {}

  @Get()
  read(@Req() request: Request): Promise<CaldavSettingsView> {
    requireAdministrator(request);
    return this.access.read();
  }

  @Put()
  async save(@Body() body: unknown, @Req() request: Request): Promise<CaldavSettingsView> {
    requireAdministrator(request);
    const parsed = await parseDto(CaldavSettingsDto, body);
    return this.access.save(
      {
        calendarUrl: parsed.calendarUrl,
        username: parsed.username,
        password: parsed.password ?? null,
        lookbackDays: parsed.lookbackDays as CaldavSettingsView['lookbackDays'] | undefined,
      },
      actorFrom(request),
    );
  }

  @Post('test')
  @HttpCode(HttpStatus.OK)
  async test(@Req() request: Request): Promise<CaldavTestResult> {
    requireAdministrator(request);
    try {
      const connection = await this.access.requireConnection();
      const result = await this.client.test(connection);
      return { ok: true, displayName: result.displayName };
    } catch (error) {
      throw new UnprocessableEntityException(failureText(error));
    }
  }

  @Get('job')
  job(@Req() request: Request): Promise<CaldavJobOverview> {
    requireAdministrator(request);
    return this.sync.overview();
  }

  @Patch('job')
  async setJob(@Body() body: unknown, @Req() request: Request): Promise<CaldavJobView> {
    requireAdministrator(request);
    const parsed = await parseDto(CaldavJobDto, body);
    return this.sync.setEnabled(parsed.enabled);
  }

  @Post('job/run')
  @HttpCode(HttpStatus.OK)
  run(@Req() request: Request): Promise<SyncRunView> {
    requireAdministrator(request);
    return this.sync.run('manual');
  }
}
