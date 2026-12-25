import { Type } from 'class-transformer';
import { IsInt, Max, Min } from 'class-validator';
import {
  APPOINTMENT_DURATION_MAX,
  APPOINTMENT_DURATION_MIN,
  APPOINTMENT_REMINDER_DAYS_MAX,
  APPOINTMENT_REMINDER_DAYS_MIN,
} from '@hp/shared';

export class AppointmentSettingsDto {
  @Type(() => Number)
  @IsInt({ message: 'Die Standardlänge ist ungültig.' })
  @Min(APPOINTMENT_DURATION_MIN, {
    message: 'Die Standardlänge liegt zwischen 1 und 1440 Minuten.',
  })
  @Max(APPOINTMENT_DURATION_MAX, {
    message: 'Die Standardlänge liegt zwischen 1 und 1440 Minuten.',
  })
  defaultDurationMinutes!: number;

  @Type(() => Number)
  @IsInt({ message: 'Der Erinnerungszeitraum ist ungültig.' })
  @Min(APPOINTMENT_REMINDER_DAYS_MIN, {
    message: 'Der Erinnerungszeitraum liegt zwischen 1 und 30 Tagen.',
  })
  @Max(APPOINTMENT_REMINDER_DAYS_MAX, {
    message: 'Der Erinnerungszeitraum liegt zwischen 1 und 30 Tagen.',
  })
  reminderDays!: number;
}
