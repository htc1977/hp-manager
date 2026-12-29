import { berlinParts, zonedInstant } from '@hp/shared';
import type { ParsedCalendarEvent } from './ics';

export type Occurrence = {
  uid: string;
  recurrenceId: string;
  startsAt: Date;
  endsAt: Date;
  allDay: boolean;
  title: string;
  transp: string;
  status: string;
};

const HORIZON_MS = 18 * 30 * 24 * 60 * 60 * 1000;

export function expandOccurrences(
  events: ParsedCalendarEvent[],
  from: Date,
  to: Date,
): Occurrence[] {
  const masters = events.filter((event) => event.recurrenceId === null);
  const overrides = events.filter((event) => event.recurrenceId !== null);
  const result: Occurrence[] = [];
  for (const master of masters) {
    if (master.status === 'CANCELLED') continue;
    const duration = master.endsAt.getTime() - master.startsAt.getTime();
    const starts = master.rrule
      ? expandRrule(master, from, new Date(Math.min(to.getTime(), from.getTime() + HORIZON_MS)))
      : [master.startsAt];
    for (const start of starts) {
      if (master.exdates.some((item) => item.getTime() === start.getTime())) continue;
      const override = overrides.find(
        (item) =>
          item.uid === master.uid &&
          item.recurrenceId !== null &&
          item.recurrenceId.getTime() === start.getTime(),
      );
      if (override) {
        if (override.status === 'CANCELLED') continue;
        if (
          override.endsAt.getTime() <= from.getTime() ||
          override.startsAt.getTime() >= to.getTime()
        ) {
          continue;
        }
        result.push(toOccurrence(override, start));
        continue;
      }
      const endsAt = new Date(start.getTime() + duration);
      if (endsAt.getTime() <= from.getTime() || start.getTime() >= to.getTime()) continue;
      result.push({
        uid: master.uid,
        recurrenceId: start.toISOString(),
        startsAt: start,
        endsAt,
        allDay: master.allDay,
        title: master.summary,
        transp: master.transp,
        status: master.status,
      });
    }
  }
  for (const override of overrides) {
    if (masters.some((master) => master.uid === override.uid)) continue;
    if (override.status === 'CANCELLED') continue;
    if (
      override.endsAt.getTime() <= from.getTime() ||
      override.startsAt.getTime() >= to.getTime()
    ) {
      continue;
    }
    result.push(toOccurrence(override, override.recurrenceId ?? override.startsAt));
  }
  return result;
}

function toOccurrence(event: ParsedCalendarEvent, recurrenceId: Date): Occurrence {
  return {
    uid: event.uid,
    recurrenceId: recurrenceId.toISOString(),
    startsAt: event.startsAt,
    endsAt: event.endsAt,
    allDay: event.allDay,
    title: event.summary,
    transp: event.transp,
    status: event.status,
  };
}

function expandRrule(event: ParsedCalendarEvent, from: Date, to: Date): Date[] {
  const fields = fieldsOf(event.rrule ?? '');
  const freq = (fields.FREQ ?? '').toUpperCase();
  if (freq !== 'DAILY' && freq !== 'WEEKLY' && freq !== 'MONTHLY') return [event.startsAt];
  const interval = Math.max(1, Number(fields.INTERVAL ?? '1') || 1);
  const count = fields.COUNT ? Number(fields.COUNT) : null;
  const until = fields.UNTIL ? parseUntil(fields.UNTIL) : null;
  const starts: Date[] = [];
  let cursor = event.startsAt;
  let emitted = 0;
  for (let step = 0; step < 800; step += 1) {
    if (until && cursor.getTime() > until.getTime()) break;
    if (count !== null && emitted >= count) break;
    if (cursor.getTime() >= to.getTime()) break;
    if (matchesByDay(cursor, fields.BYDAY, freq)) {
      starts.push(cursor);
      emitted += 1;
    }
    const next = nextCursor(cursor, freq, interval, event.startsAt);
    if (!next || next.getTime() <= cursor.getTime()) break;
    cursor = next;
    if (cursor.getTime() < from.getTime() && emitted === 0 && step > 400) break;
  }
  return starts.length > 0 ? starts : [event.startsAt];
}

function nextCursor(current: Date, freq: string, interval: number, origin: Date): Date | null {
  const parts = berlinParts(current);
  if (freq === 'DAILY') {
    return (
      zonedInstant({ ...parts, day: parts.day + interval }, 'Europe/Berlin') ??
      addUtcDays(current, interval)
    );
  }
  if (freq === 'WEEKLY') {
    return addUtcDays(current, 7 * interval);
  }
  const originParts = berlinParts(origin);
  const monthIndex = parts.month - 1 + interval;
  const year = parts.year + Math.floor(monthIndex / 12);
  const month = (monthIndex % 12) + 1;
  return (
    zonedInstant(
      {
        year,
        month,
        day: originParts.day,
        hour: originParts.hour,
        minute: originParts.minute,
        second: originParts.second,
      },
      'Europe/Berlin',
    ) ?? null
  );
}

function matchesByDay(date: Date, byday: string | undefined, freq: string): boolean {
  if (!byday || freq === 'MONTHLY') return true;
  const wanted = byday.split(',').map((item) => item.replace(/^[+-]?\d+/, '').toUpperCase());
  const weekday = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'][
    new Date(
      Date.UTC(berlinParts(date).year, berlinParts(date).month - 1, berlinParts(date).day),
    ).getUTCDay()
  ];
  return wanted.includes(weekday ?? '');
}

function addUtcDays(date: Date, days: number): Date {
  return new Date(date.getTime() + days * 24 * 60 * 60 * 1000);
}

function parseUntil(value: string): Date | null {
  const match = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})Z?)?$/.exec(value);
  if (!match) return null;
  return new Date(
    Date.UTC(
      Number(match[1]),
      Number(match[2]) - 1,
      Number(match[3]),
      Number(match[4] ?? 23),
      Number(match[5] ?? 59),
      Number(match[6] ?? 59),
    ),
  );
}

function fieldsOf(value: string): Record<string, string> {
  const fields: Record<string, string> = {};
  for (const part of value.split(';')) {
    const eq = part.indexOf('=');
    if (eq <= 0) continue;
    fields[part.slice(0, eq).toUpperCase()] = part.slice(eq + 1);
  }
  return fields;
}
