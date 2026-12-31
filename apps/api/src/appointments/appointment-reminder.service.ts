import { Inject, Injectable, Logger, UnprocessableEntityException } from '@nestjs/common';
import {
  appointmentReminderDue,
  type AppointmentReminderPendingView,
  type AppointmentReminderRunView,
} from '@hp/shared';
import { AppointmentSettingsService } from '../admin/appointment-settings.service';
import { Exclusive } from '../caldav/exclusive';
import { failureText } from '../caldav/job-summary';
import { SmtpMailer } from '../mail/smtp-mailer';
import { withDatabase } from '../prisma/database';
import { PrismaService } from '../prisma/prisma.service';
import { appointmentReminderMail } from './appointment-reminder-mail';

@Injectable()
export class AppointmentReminderService {
  private readonly logger = new Logger(AppointmentReminderService.name);
  private readonly lock = new Exclusive();

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(AppointmentSettingsService) private readonly settings: AppointmentSettingsService,
    @Inject(SmtpMailer) private readonly mailer: SmtpMailer,
  ) {}

  run(now = new Date(), requireMail = true): Promise<AppointmentReminderRunView> {
    return this.lock.run(() => this.execute(now, requireMail));
  }

  pending(now = new Date()): Promise<AppointmentReminderPendingView> {
    return withDatabase(async () => {
      const settings = await this.settings.read();
      const rows = await this.prisma.appointment.findMany({
        where: {
          status: 'confirmed',
          startsAt: { gt: now },
          reminderSentAt: null,
        },
        include: {
          patient: { select: { email: true, deletionRequestedAt: true } },
        },
      });
      const count = rows.filter(
        (row) =>
          appointmentReminderDue(row.startsAt, now, settings.reminderDays) &&
          !row.patient.deletionRequestedAt &&
          row.patient.email.trim().length > 0,
      ).length;
      return { count };
    });
  }

  private async execute(now: Date, requireMail: boolean): Promise<AppointmentReminderRunView> {
    return withDatabase(async () => {
      const settings = await this.settings.read();
      if (!(await this.mailer.debugEnabled())) {
        try {
          await this.mailer.assertConfigured();
        } catch (error) {
          if (requireMail) throw new UnprocessableEntityException(failureText(error));
          return { sent: 0, skipped: 0, failed: 0 };
        }
      }
      const rows = await this.prisma.appointment.findMany({
        where: {
          status: 'confirmed',
          startsAt: { gt: now },
          reminderSentAt: null,
        },
        include: {
          patient: { select: { name: true, email: true, deletionRequestedAt: true } },
        },
        orderBy: [{ startsAt: 'asc' }, { id: 'asc' }],
      });
      const summary: AppointmentReminderRunView = { sent: 0, skipped: 0, failed: 0 };
      for (const row of rows) {
        if (!appointmentReminderDue(row.startsAt, now, settings.reminderDays)) {
          summary.skipped += 1;
          continue;
        }
        if (row.patient.deletionRequestedAt || row.patient.email.trim().length === 0) {
          summary.skipped += 1;
          continue;
        }
        try {
          const mail = appointmentReminderMail({
            patientName: row.patient.name,
            title: row.title,
            startsAt: row.startsAt,
            location: row.location,
          });
          await this.mailer.sendOutgoing(
            { to: row.patient.email, ...mail },
            'appointment-reminder',
          );
          await this.prisma.appointment.update({
            where: { id: row.id },
            data: { reminderSentAt: now },
          });
          summary.sent += 1;
        } catch (error) {
          summary.failed += 1;
          this.logger.warn(`Terminerinnerung ${row.id}: ${failureText(error)}`);
        }
      }
      return summary;
    });
  }
}
