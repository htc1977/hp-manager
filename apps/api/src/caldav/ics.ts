import { zonedInstant, type BerlinParts } from '@hp/shared';

const PRODID = '-//Praxisverwaltung//hp//DE';

export type CalendarEvent = {
  uid: string;
  startsAt: Date;
  endsAt: Date;
  title: string;
  location: string;
  notes: string;
  sequence: number;
  now: Date;
};

export type ParsedEvent = {
  uid: string;
  startsAt: Date;
  endsAt: Date;
  sequence: number;
  lastModified: Date | null;
  summary: string;
};

export function buildEvent(event: CalendarEvent): string {
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    `PRODID:${PRODID}`,
    'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT',
    `UID:${event.uid}`,
    `DTSTAMP:${formatUtc(event.now)}`,
    `DTSTART:${formatUtc(event.startsAt)}`,
    `DTEND:${formatUtc(event.endsAt)}`,
    `SEQUENCE:${event.sequence}`,
    `SUMMARY:${escapeText(event.title)}`,
    `LAST-MODIFIED:${formatUtc(event.now)}`,
  ];
  if (event.location.trim().length > 0) lines.push(`LOCATION:${escapeText(event.location)}`);
  if (event.notes.trim().length > 0) lines.push(`DESCRIPTION:${escapeText(event.notes)}`);
  lines.push('END:VEVENT', 'END:VCALENDAR');
  return `${lines.flatMap(fold).join('\r\n')}\r\n`;
}

export function parseEvent(body: string): ParsedEvent | null {
  const props = properties(body);
  const uid = props.find((item) => item.name === 'UID')?.value ?? '';
  const summary = unescapeText(props.find((item) => item.name === 'SUMMARY')?.value ?? '');
  const sequence = Number(props.find((item) => item.name === 'SEQUENCE')?.value ?? '0');
  const startsAt = instant(props.find((item) => item.name === 'DTSTART'));
  const endsAt = endInstant(props, startsAt);
  const lastModified = instant(props.find((item) => item.name === 'LAST-MODIFIED'));
  if (!uid || !startsAt || !endsAt || !Number.isInteger(sequence)) return null;
  return {
    uid,
    startsAt,
    endsAt,
    sequence,
    lastModified,
    summary,
  };
}

function endInstant(props: Property[], startsAt: Date | null): Date | null {
  const end = instant(props.find((item) => item.name === 'DTEND'));
  if (end) return end;
  if (!startsAt) return null;
  const duration = props.find((item) => item.name === 'DURATION')?.value;
  if (!duration) return null;
  const ms = durationMs(duration);
  if (ms === null) return null;
  return new Date(startsAt.getTime() + ms);
}

type Property = { name: string; params: Record<string, string>; value: string };

function properties(body: string): Property[] {
  const unfolded: string[] = [];
  for (const line of body.split(/\r?\n/)) {
    if (line.startsWith(' ') || line.startsWith('\t')) {
      const last = unfolded.length - 1;
      if (last >= 0) unfolded[last] = `${unfolded[last]}${line.slice(1)}`;
      continue;
    }
    if (line.length > 0) unfolded.push(line);
  }
  const props: Property[] = [];
  let inside = false;
  for (const line of unfolded) {
    if (line === 'BEGIN:VEVENT') {
      inside = true;
      continue;
    }
    if (line === 'END:VEVENT') break;
    if (!inside) continue;
    const parsed = property(line);
    if (parsed) props.push(parsed);
  }
  return props;
}

function property(line: string): Property | null {
  const colon = line.indexOf(':');
  if (colon <= 0) return null;
  const left = line.slice(0, colon);
  const value = line.slice(colon + 1);
  const [name, ...rawParams] = left.split(';');
  if (!name) return null;
  const params: Record<string, string> = {};
  for (const raw of rawParams) {
    const eq = raw.indexOf('=');
    if (eq <= 0) continue;
    params[raw.slice(0, eq).toUpperCase()] = raw.slice(eq + 1).replace(/^"|"$/g, '');
  }
  return { name: name.toUpperCase(), params, value };
}

function instant(prop: Property | undefined): Date | null {
  if (!prop) return null;
  if (prop.params.VALUE === 'DATE' && /^\d{8}$/.test(prop.value)) {
    const parts = dateParts(prop.value);
    if (!parts) return null;
    return zonedInstant({ ...parts, hour: 0, minute: 0, second: 0 }, 'Europe/Berlin');
  }
  const match = /^(\d{8})T(\d{6})(Z)?$/.exec(prop.value);
  if (!match) return null;
  const day = dateParts(match[1] ?? '');
  const clock = clockParts(match[2] ?? '');
  if (!day || !clock) return null;
  const parts = { ...day, ...clock };
  if (match[3] === 'Z' || prop.params.TZID === 'UTC' || prop.params.TZID === 'Etc/UTC') {
    return new Date(
      Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second),
    );
  }
  return zonedInstant(parts, prop.params.TZID || 'Europe/Berlin');
}

function dateParts(value: string): Pick<BerlinParts, 'year' | 'month' | 'day'> | null {
  const match = /^(\d{4})(\d{2})(\d{2})$/.exec(value);
  if (!match) return null;
  return { year: Number(match[1]), month: Number(match[2]), day: Number(match[3]) };
}

function clockParts(value: string): Pick<BerlinParts, 'hour' | 'minute' | 'second'> | null {
  const match = /^(\d{2})(\d{2})(\d{2})$/.exec(value);
  if (!match) return null;
  return { hour: Number(match[1]), minute: Number(match[2]), second: Number(match[3]) };
}

function durationMs(value: string): number | null {
  const match = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(value);
  if (!match) return null;
  const days = Number(match[1] ?? 0);
  const hours = Number(match[2] ?? 0);
  const minutes = Number(match[3] ?? 0);
  const seconds = Number(match[4] ?? 0);
  if (![days, hours, minutes, seconds].every(Number.isInteger)) return null;
  return (((days * 24 + hours) * 60 + minutes) * 60 + seconds) * 1000;
}

function formatUtc(date: Date): string {
  return date
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d{3}Z$/, 'Z');
}

function escapeText(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/\n/g, '\\n')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,');
}

function unescapeText(value: string): string {
  let out = '';
  for (let index = 0; index < value.length; index += 1) {
    const char = value[index];
    if (char === '\\' && index + 1 < value.length) {
      const next = value[index + 1];
      out += next === 'n' || next === 'N' ? '\n' : next;
      index += 1;
      continue;
    }
    out += char;
  }
  return out;
}

function fold(line: string): string[] {
  if (line.length <= 73) return [line];
  const lines = [line.slice(0, 73)];
  let rest = line.slice(73);
  while (rest.length > 72) {
    lines.push(` ${rest.slice(0, 72)}`);
    rest = rest.slice(72);
  }
  if (rest.length > 0) lines.push(` ${rest}`);
  return lines;
}
