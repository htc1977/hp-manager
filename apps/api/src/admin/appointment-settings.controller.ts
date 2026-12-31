import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Post,
  Put,
  Req,
} from '@nestjs/common';
import type {
  AppointmentReminderPendingView,
  AppointmentReminderRunView,
  AppointmentSettings,
} from '@hp/shared';
import type { Request } from 'express';
import { AppointmentReminderService } from '../appointments/appointment-reminder.service';
import { actorFrom } from '../audit/actor';
import { parseDto } from '../http/parse-dto';
import { requireAdministrator } from '../users/access';
import { AppointmentSettingsService } from './appointment-settings.service';
import { AppointmentSettingsDto } from './dto/appointment-settings.dto';

@Controller()
export class AppointmentSettingsController {
  constructor(
    @Inject(AppointmentSettingsService) private readonly settings: AppointmentSettingsService,
    @Inject(AppointmentReminderService) private readonly reminders: AppointmentReminderService,
  ) {}

  @Get('appointment-settings')
  readForStaff(): Promise<AppointmentSettings> {
    return this.settings.read();
  }

  @Get('admin/appointment-settings')
  read(@Req() request: Request): Promise<AppointmentSettings> {
    requireAdministrator(request);
    return this.settings.read();
  }

  @Put('admin/appointment-settings')
  async save(@Body() body: unknown, @Req() request: Request): Promise<AppointmentSettings> {
    requireAdministrator(request);
    const parsed = await parseDto(AppointmentSettingsDto, body);
    return this.settings.save(parsed, actorFrom(request));
  }

  @Get('admin/appointment-reminders/pending')
  pending(@Req() request: Request): Promise<AppointmentReminderPendingView> {
    requireAdministrator(request);
    return this.reminders.pending();
  }

  @Post('admin/appointment-reminders/run')
  @HttpCode(HttpStatus.OK)
  run(@Req() request: Request): Promise<AppointmentReminderRunView> {
    requireAdministrator(request);
    return this.reminders.run();
  }
}
