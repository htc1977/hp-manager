const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const LOCAL = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/;
const BERLIN = 'Europe/Berlin';

export type BerlinParts = {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
};

export function berlinParts(date: Date): BerlinParts {
  const parts = zoneParts(date, BERLIN);
  if (!parts) throw new Error('Europe/Berlin ist keine gültige Zeitzone.');
  return parts;
}

/** Slot des laufenden 15-Minuten-Blocks in Europe/Berlin, `JJJJ-MM-TTTHH:mm`. */
export function caldavSyncSlot(now = new Date()): string {
  const parts = berlinParts(now);
  const minute = parts.minute - (parts.minute % 15);
  return `${pad(parts.year, 4)}-${pad(parts.month)}-${pad(parts.day)}T${pad(parts.hour)}:${pad(minute)}`;
}

/** Berliner Wanduhr `JJJJ-MM-TTTHH:mm` oder ISO-Zeitpunkt mit `Z` oder Offset. */
export function parseAppointmentInstant(value: string): Date | null {
  const text = value.trim();
  const local = LOCAL.exec(text);
  if (local && !hasZone(text)) {
    return zonedInstant(
      {
        year: Number(local[1]),
        month: Number(local[2]),
        day: Number(local[3]),
        hour: Number(local[4]),
        minute: Number(local[5]),
        second: Number(local[6] ?? 0),
      },
      BERLIN,
    );
  }
  if (!hasZone(text)) return null;
  const parsed = new Date(text);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

export function formatBerlinInput(date: Date): string {
  const parts = berlinParts(date);
  return `${pad(parts.year, 4)}-${pad(parts.month)}-${pad(parts.day)}T${pad(parts.hour)}:${pad(parts.minute)}`;
}

export function startOfBerlinDay(isoDate: string): Date | null {
  if (!DATE.test(isoDate)) return null;
  return parseAppointmentInstant(`${isoDate}T00:00:00`);
}

/** Beginn des folgenden Berliner Kalendertags. Die Obergrenze eines Zeitraums ist exklusiv. */
export function nextBerlinDay(isoDate: string): Date | null {
  const match = DATE.exec(isoDate);
  if (!match) return null;
  const cursor = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  cursor.setUTCDate(cursor.getUTCDate() + 1);
  const next = `${pad(cursor.getUTCFullYear(), 4)}-${pad(cursor.getUTCMonth() + 1)}-${pad(cursor.getUTCDate())}`;
  return startOfBerlinDay(next);
}

function hasZone(value: string): boolean {
  return /(?:[zZ]|[+-]\d{2}:\d{2})$/.test(value);
}

function zoneParts(date: Date, timeZone: string): BerlinParts | null {
  try {
    const formatted = new Intl.DateTimeFormat('en-GB', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    }).formatToParts(date);
    const bag: Record<string, string> = {};
    for (const part of formatted) bag[part.type] = part.value;
    let hour = Number(bag.hour);
    if (hour === 24) hour = 0;
    return {
      year: Number(bag.year),
      month: Number(bag.month),
      day: Number(bag.day),
      hour,
      minute: Number(bag.minute),
      second: Number(bag.second),
    };
  } catch {
    return null;
  }
}

/** Frühester UTC-Zeitpunkt, dessen Wanduhr in der Zone zu den Teilen passt. */
export function zonedInstant(parts: BerlinParts, timeZone: string): Date | null {
  if (!validClock(parts)) return null;
  for (let offset = 14 * 60; offset >= -14 * 60; offset -= 15) {
    const utc = new Date(
      Date.UTC(
        parts.year,
        parts.month - 1,
        parts.day,
        parts.hour,
        parts.minute - offset,
        parts.second,
      ),
    );
    const got = zoneParts(utc, timeZone);
    if (
      got &&
      got.year === parts.year &&
      got.month === parts.month &&
      got.day === parts.day &&
      got.hour === parts.hour &&
      got.minute === parts.minute &&
      got.second === parts.second
    ) {
      return utc;
    }
  }
  return null;
}

function validClock(parts: BerlinParts): boolean {
  if (parts.month < 1 || parts.month > 12 || parts.day < 1 || parts.day > 31) return false;
  if (parts.hour < 0 || parts.hour > 23 || parts.minute < 0 || parts.minute > 59) return false;
  if (parts.second < 0 || parts.second > 59) return false;
  const probe = new Date(Date.UTC(parts.year, parts.month - 1, parts.day));
  return (
    probe.getUTCFullYear() === parts.year &&
    probe.getUTCMonth() === parts.month - 1 &&
    probe.getUTCDate() === parts.day
  );
}

function pad(value: number, width = 2): string {
  return String(value).padStart(width, '0');
}
