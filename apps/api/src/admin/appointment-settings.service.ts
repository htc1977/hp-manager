import { Inject, Injectable, UnprocessableEntityException } from '@nestjs/common';
import {
  APPOINTMENT_DEFAULT_DURATION_MINUTES,
  APPOINTMENT_REMINDER_DAYS_DEFAULT,
  DEFAULT_CALENDAR_HOURS,
  appointmentDurationError,
  appointmentReminderDaysError,
  calendarHoursError,
  type AppointmentSettings,
  type CalendarDayHours,
} from '@hp/shared';
import { Prisma } from '@prisma/client';
import { diffRecords } from '../audit/record';
import { withDatabase } from '../prisma/database';
import { PrismaService } from '../prisma/prisma.service';

const DEFAULTS: AppointmentSettings = {
  defaultDurationMinutes: APPOINTMENT_DEFAULT_DURATION_MINUTES,
  reminderDays: APPOINTMENT_REMINDER_DAYS_DEFAULT,
  calendarHours: DEFAULT_CALENDAR_HOURS,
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

  save(
    input: {
      defaultDurationMinutes: number;
      reminderDays: number;
      calendarHours?: CalendarDayHours[];
    },
    actor: string,
  ): Promise<AppointmentSettings> {
    return withDatabase(async () => {
      const current = await this.prisma.appointmentSettings.findUnique({ where: { singleton: 1 } });
      const before = current ? toSettings(current) : null;
      const next = normalize({
        defaultDurationMinutes: input.defaultDurationMinutes,
        reminderDays: input.reminderDays,
        calendarHours: input.calendarHours ?? before?.calendarHours ?? DEFAULTS.calendarHours,
      });
      if (before && same(before, next)) return before;
      await this.prisma.$transaction(async (tx) => {
        await tx.appointmentSettings.upsert({
          where: { singleton: 1 },
          create: {
            singleton: 1,
            defaultDurationMinutes: next.defaultDurationMinutes,
            reminderDays: next.reminderDays,
            calendarHours: next.calendarHours as unknown as Prisma.InputJsonValue,
          },
          update: {
            defaultDurationMinutes: next.defaultDurationMinutes,
            reminderDays: next.reminderDays,
            calendarHours: next.calendarHours as unknown as Prisma.InputJsonValue,
          },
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
  const hours = input.calendarHours ?? DEFAULT_CALENDAR_HOURS;
  const hoursProblem = calendarHoursError(hours);
  if (hoursProblem) throw new UnprocessableEntityException(hoursProblem);
  return {
    defaultDurationMinutes: input.defaultDurationMinutes,
    reminderDays: input.reminderDays,
    calendarHours: hours.map((day) => ({
      weekday: day.weekday,
      closed: day.closed,
      start: day.start,
      end: day.end,
    })),
  };
}

function toSettings(row: {
  defaultDurationMinutes: number;
  reminderDays: number;
  calendarHours: Prisma.JsonValue;
}): AppointmentSettings {
  return {
    defaultDurationMinutes: row.defaultDurationMinutes,
    reminderDays: row.reminderDays,
    calendarHours: readHours(row.calendarHours),
  };
}

function readHours(value: Prisma.JsonValue): CalendarDayHours[] {
  if (!Array.isArray(value) || value.length !== 7) return DEFAULT_CALENDAR_HOURS;
  const days: CalendarDayHours[] = [];
  for (const item of value) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return DEFAULT_CALENDAR_HOURS;
    const row = item as Record<string, unknown>;
    if (typeof row.weekday !== 'number' || typeof row.closed !== 'boolean') {
      return DEFAULT_CALENDAR_HOURS;
    }
    if (typeof row.start !== 'string' || typeof row.end !== 'string') return DEFAULT_CALENDAR_HOURS;
    days.push({ weekday: row.weekday, closed: row.closed, start: row.start, end: row.end });
  }
  return calendarHoursError(days) ? DEFAULT_CALENDAR_HOURS : days;
}

function flat(settings: AppointmentSettings): Record<string, string> {
  return {
    defaultDurationMinutes: String(settings.defaultDurationMinutes),
    reminderDays: String(settings.reminderDays),
    calendarHours: JSON.stringify(settings.calendarHours),
  };
}

function same(left: AppointmentSettings, right: AppointmentSettings): boolean {
  return JSON.stringify(flat(left)) === JSON.stringify(flat(right));
}
