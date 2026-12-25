import { Inject, Injectable, UnprocessableEntityException } from '@nestjs/common';
import {
  APPOINTMENT_DEFAULT_DURATION_MINUTES,
  APPOINTMENT_REMINDER_DAYS_DEFAULT,
  appointmentDurationError,
  appointmentReminderDaysError,
  type AppointmentSettings,
} from '@hp/shared';
import { Prisma } from '@prisma/client';
import { diffRecords } from '../audit/record';
import { withDatabase } from '../prisma/database';
import { PrismaService } from '../prisma/prisma.service';

const DEFAULTS: AppointmentSettings = {
  defaultDurationMinutes: APPOINTMENT_DEFAULT_DURATION_MINUTES,
  reminderDays: APPOINTMENT_REMINDER_DAYS_DEFAULT,
};

@Injectable()
export class AppointmentSettingsService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  read(): Promise<AppointmentSettings> {
    return withDatabase(async () => {
      const row = await this.prisma.appointmentSettings.findUnique({ where: { singleton: 1 } });
      return row ? toSettings(row) : DEFAULTS;
    });
  }

  save(input: AppointmentSettings, actor: string): Promise<AppointmentSettings> {
    return withDatabase(async () => {
      const next = normalize(input);
      const current = await this.prisma.appointmentSettings.findUnique({ where: { singleton: 1 } });
      const before = current ? toSettings(current) : null;
      if (before && same(before, next)) return before;
      await this.prisma.$transaction(async (tx) => {
        await tx.appointmentSettings.upsert({
          where: { singleton: 1 },
          create: { singleton: 1, ...next },
          update: next,
        });
        const changed = diffRecords(flat(before ?? DEFAULTS), flat(next));
        if (changed) {
          await tx.auditEvent.create({
            data: {
              actor,
              at: new Date(),
              entityType: 'appointment_settings',
              entityId: '1',
              before: before ? changed.before : Prisma.JsonNull,
              after: changed.after,
            },
          });
        }
      });
      return next;
    });
  }
}

export function normalize(input: AppointmentSettings): AppointmentSettings {
  const durationProblem = appointmentDurationError(input.defaultDurationMinutes);
  if (durationProblem) throw new UnprocessableEntityException(durationProblem);
  const reminderProblem = appointmentReminderDaysError(input.reminderDays);
  if (reminderProblem) throw new UnprocessableEntityException(reminderProblem);
  return {
    defaultDurationMinutes: input.defaultDurationMinutes,
    reminderDays: input.reminderDays,
  };
}

function toSettings(row: {
  defaultDurationMinutes: number;
  reminderDays: number;
}): AppointmentSettings {
  return {
    defaultDurationMinutes: row.defaultDurationMinutes,
    reminderDays: row.reminderDays,
  };
}

function flat(settings: AppointmentSettings): Record<string, string> {
  return {
    defaultDurationMinutes: String(settings.defaultDurationMinutes),
    reminderDays: String(settings.reminderDays),
  };
}

function same(left: AppointmentSettings, right: AppointmentSettings): boolean {
  return JSON.stringify(flat(left)) === JSON.stringify(flat(right));
}
