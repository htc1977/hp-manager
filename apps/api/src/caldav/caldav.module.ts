import { Module } from '@nestjs/common';
import { AppointmentsController } from '../appointments/appointments.controller';
import { AppointmentsService } from '../appointments/appointments.service';
import { CaldavAccess } from './caldav-access';
import { CaldavAdminController } from './caldav-admin.controller';
import { CaldavClient } from './caldav-client';
import { CaldavCronService } from './cron.service';
import { AppointmentSyncService } from './sync.service';

@Module({
  controllers: [CaldavAdminController, AppointmentsController],
  providers: [
    CaldavAccess,
    CaldavClient,
    AppointmentSyncService,
    CaldavCronService,
    AppointmentsService,
  ],
  exports: [AppointmentSyncService],
})
export class CaldavModule {}
