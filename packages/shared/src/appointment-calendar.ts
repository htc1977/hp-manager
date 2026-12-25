import { berlinParts, parseAppointmentInstant, startOfBerlinDay } from './time';
import type { AppointmentStatus } from './appointments';

export const APPOINTMENT_DEFAULT_DURATION_MINUTES = 60;
export const APPOINTMENT_DURATION_MIN = 1;
export const APPOINTMENT_DURATION_MAX = 1440;
export const APPOINTMENT_REMINDER_DAYS_DEFAULT = 1;
export const APPOINTMENT_REMINDER_DAYS_MIN = 1;
export const APPOINTMENT_REMINDER_DAYS_MAX = 30;
export const APPOINTMENT_CALENDAR_MAX_DAYS = 31;
export const APPOINTMENT_REMINDER_JOB = 'appointment_reminder';
export const APPOINTMENT_REMINDER_SCHEDULE_LABEL = 'alle 15 Minuten';

const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

export type IsoWeek = {
  year: number;
  week: number;
};

export type OccupyingAppointment = {
  status: AppointmentStatus;
  startsAt: string;
  endsAt: string;
  proposedStartsAt?: string | null;
  proposedEndsAt?: string | null;
};

/** Zwei Intervalle überlappen, wenn jedes vor dem Ende des anderen beginnt. */
export function rangesOverlap(aStart: Date, aEnd: Date, bStart: Date, bEnd: Date): boolean {
  return aStart.getTime() < bEnd.getTime() && bStart.getTime() < aEnd.getTime();
}

/** Belegende Zeit: Vorschlag bei externer Änderung, sonst bestätigt. Gelöschte und abgesagte zählen nicht. */
export function occupyingRange(
  item: OccupyingAppointment,
): { startsAt: Date; endsAt: Date } | null {
  if (item.status === 'externally_deleted' || item.status === 'cancelled') return null;
  if (item.status === 'externally_changed' && item.proposedStartsAt && item.proposedEndsAt) {
    const startsAt = new Date(item.proposedStartsAt);
    const endsAt = new Date(item.proposedEndsAt);
    if (!Number.isNaN(startsAt.getTime()) && !Number.isNaN(endsAt.getTime())) {
      return { startsAt, endsAt };
    }
  }
  const startsAt = new Date(item.startsAt);
  const endsAt = new Date(item.endsAt);
  if (Number.isNaN(startsAt.getTime()) || Number.isNaN(endsAt.getTime())) return null;
  return { startsAt, endsAt };
}

export function addCalendarDays(isoDate: string, days: number): string | null {
  const match = DATE.exec(isoDate);
  if (!match) return null;
  const cursor = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  cursor.setUTCDate(cursor.getUTCDate() + days);
  return `${pad(cursor.getUTCFullYear(), 4)}-${pad(cursor.getUTCMonth() + 1)}-${pad(cursor.getUTCDate())}`;
}

/** ISO-Kalenderwoche des Berliner Kalendertags. */
export function isoWeekOfBerlinDate(isoDate: string): IsoWeek | null {
  const match = DATE.exec(isoDate);
  if (!match) return null;
  const utc = Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  const date = new Date(utc);
  const weekday = date.getUTCDay() || 7;
  date.setUTCDate(date.getUTCDate() + 4 - weekday);
  const year = date.getUTCFullYear();
  const yearStart = Date.UTC(year, 0, 1);
  const week = Math.ceil(((date.getTime() - yearStart) / 86_400_000 + 1) / 7);
  return { year, week };
}

/** Montag der ISO-Woche als JJJJ-MM-TT. */
export function mondayOfIsoWeek(year: number, week: number): string | null {
  if (!Number.isInteger(year) || !Number.isInteger(week) || week < 1 || week > 53) return null;
  const jan4 = new Date(Date.UTC(year, 0, 4));
  const weekday = jan4.getUTCDay() || 7;
  const monday = new Date(jan4);
  monday.setUTCDate(jan4.getUTCDate() - weekday + 1 + (week - 1) * 7);
  const iso = `${pad(monday.getUTCFullYear(), 4)}-${pad(monday.getUTCMonth() + 1)}-${pad(monday.getUTCDate())}`;
  const check = isoWeekOfBerlinDate(iso);
  if (!check || check.year !== year || check.week !== week) return null;
  return iso;
}

export function weekInputValue(iso: IsoWeek): string {
  return `${pad(iso.year, 4)}-W${pad(iso.week)}`;
}

export function parseWeekInput(value: string): IsoWeek | null {
  const match = /^(\d{4})-W(\d{2})$/.exec(value.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const week = Number(match[2]);
  return mondayOfIsoWeek(year, week) ? { year, week } : null;
}

export function berlinDateOfInstant(iso: string): string | null {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  const parts = berlinParts(date);
  return `${pad(parts.year, 4)}-${pad(parts.month)}-${pad(parts.day)}`;
}

export function addBerlinMinutes(local: string, minutes: number): string | null {
  const start = parseAppointmentInstant(local);
  if (!start) return null;
  const next = new Date(start.getTime() + minutes * 60_000);
  const parts = berlinParts(next);
  return `${pad(parts.year, 4)}-${pad(parts.month)}-${pad(parts.day)}T${pad(parts.hour)}:${pad(parts.minute)}`;
}

export function appointmentDurationError(value: number): string | null {
  if (
    !Number.isInteger(value) ||
    value < APPOINTMENT_DURATION_MIN ||
    value > APPOINTMENT_DURATION_MAX
  ) {
    return 'Die Standardlänge liegt zwischen 1 und 1440 Minuten.';
  }
  return null;
}

export function appointmentReminderDaysError(value: number): string | null {
  if (
    !Number.isInteger(value) ||
    value < APPOINTMENT_REMINDER_DAYS_MIN ||
    value > APPOINTMENT_REMINDER_DAYS_MAX
  ) {
    return 'Der Erinnerungszeitraum liegt zwischen 1 und 30 Tagen.';
  }
  return null;
}

/** Erinnerung ist fällig, sobald der Berliner Kalendertag den Vorlauf erreicht und der Beginn noch aussteht. */
export function appointmentReminderDue(startsAt: Date, now: Date, reminderDays: number): boolean {
  if (now.getTime() >= startsAt.getTime()) return false;
  const appointmentDay = berlinDateOfInstant(startsAt.toISOString());
  if (!appointmentDay) return false;
  const reminderDay = addCalendarDays(appointmentDay, -reminderDays);
  if (!reminderDay) return false;
  return berlinDay(now) >= reminderDay;
}

function berlinDay(date: Date): string {
  const parts = berlinParts(date);
  return `${pad(parts.year, 4)}-${pad(parts.month)}-${pad(parts.day)}`;
}

export function calendarDayCount(from: string, to: string): number | null {
  const start = startOfBerlinDay(from);
  const end = startOfBerlinDay(to);
  if (!start || !end) return null;
  const days = Math.round((end.getTime() - start.getTime()) / 86_400_000);
  return days;
}

function pad(value: number, width = 2): string {
  return String(value).padStart(width, '0');
}
