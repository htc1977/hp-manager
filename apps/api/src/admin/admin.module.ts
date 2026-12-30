import { Module } from '@nestjs/common';
import { AppointmentReminderCronService } from '../appointments/appointment-reminder-cron.service';
import { AppointmentReminderService } from '../appointments/appointment-reminder.service';
import { SmtpMailer } from '../mail/smtp-mailer';
import { AdminController } from './admin.controller';
import { AppointmentSettingsController } from './appointment-settings.controller';
import { AppointmentSettingsService } from './appointment-settings.service';
import { BrandingController } from './branding.controller';
import { BrandingService } from './branding.service';
import { DocumentLetterheadController } from './document-letterhead.controller';
import { DocumentLetterheadService } from './document-letterhead.service';
import { FontsService } from './fonts.service';
import { InvoiceLayoutController } from './invoice-layout.controller';
import { InvoiceLayoutService } from './invoice-layout.service';
import { MailDebugService } from './mail-debug.service';
import { MailTemplateController } from './mail-template.controller';
import { MailTemplateService } from './mail-template.service';
import { PracticeController } from './practice.controller';
import { PracticeService } from './practice.service';

@Module({
  controllers: [
    AdminController,
    MailTemplateController,
    AppointmentSettingsController,
    BrandingController,
    InvoiceLayoutController,
    DocumentLetterheadController,
    PracticeController,
  ],
  providers: [
    MailDebugService,
    MailTemplateService,
    BrandingService,
    FontsService,
    InvoiceLayoutService,
    DocumentLetterheadService,
    AppointmentSettingsService,
    AppointmentReminderService,
    AppointmentReminderCronService,
    SmtpMailer,
    PracticeService,
  ],
  exports: [
    BrandingService,
    FontsService,
    InvoiceLayoutService,
    DocumentLetterheadService,
    AppointmentSettingsService,
  ],
})
export class AdminModule {}
