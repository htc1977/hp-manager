import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsInt,
  IsOptional,
  IsString,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';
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

  @IsOptional()
  @IsArray({ message: 'Die Kalenderzeiten sind ungültig.' })
  @ValidateNested({ each: true })
  @Type(() => CalendarDayHoursDto)
  calendarHours?: CalendarDayHoursDto[];
}

export class CalendarDayHoursDto {
  @Type(() => Number)
  @IsInt({ message: 'Der Wochentag ist ungültig.' })
  @Min(1)
  @Max(7)
  weekday!: number;

  @IsBoolean({ message: 'Der Schalter geschlossen ist ungültig.' })
  closed!: boolean;

  @IsString({ message: 'Die Kalenderzeit ist ungültig.' })
  start!: string;

  @IsString({ message: 'Die Kalenderzeit ist ungültig.' })
  end!: string;
}
