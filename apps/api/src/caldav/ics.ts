import { zonedInstant, type BerlinParts } from '@hp/shared';
import { displayZoneToIana } from './windows-zones';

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

export type ParsedCalendarEvent = ParsedEvent & {
  allDay: boolean;
  status: string;
  transp: string;
  rrule: string | null;
  recurrenceId: Date | null;
  exdates: Date[];
  location: string;
  notes: string;
};

export type ParseFailure = { ok: false; reason: string };
export type ParseSuccess = { ok: true; event: ParsedEvent };
export type ParseResult = ParseSuccess | ParseFailure;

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
  const parsed = parseEventResult(body);
  return parsed.ok ? parsed.event : null;
}

export function parseEventResult(body: string): ParseResult {
  const calendar = parseCalendar(body);
  if (!calendar.ok) return calendar;
  const first = calendar.events[0];
  if (!first) return { ok: false, reason: 'kein VEVENT' };
  if (!first.uid) return { ok: false, reason: 'UID fehlt' };
  return {
    ok: true,
    event: {
      uid: first.uid,
      startsAt: first.startsAt,
      endsAt: first.endsAt,
      sequence: first.sequence,
      lastModified: first.lastModified,
      summary: first.summary,
    },
  };
}

export function parseCalendar(
  body: string,
): { ok: true; events: ParsedCalendarEvent[] } | ParseFailure {
  const source = stripBom(body);
  const unfolded = unfold(source);
  if (unfolded.length === 0) return { ok: false, reason: 'leerer Kalendereintrag' };
  const zones = readTimezones(unfolded);
  const blocks = veventBlocks(unfolded);
  if (blocks.length === 0) return { ok: false, reason: 'kein VEVENT' };
  const events: ParsedCalendarEvent[] = [];
  for (const block of blocks) {
    const parsed = parseVevent(block, zones);
    if (!parsed.ok) return parsed;
    events.push(parsed.event);
  }
  return { ok: true, events };
}

type Property = { name: string; params: Record<string, string>; value: string };

type Observance = {
  kind: 'STANDARD' | 'DAYLIGHT';
  startsAt: Date | null;
  offsetToMinutes: number;
  rrule: string | null;
};

type TimeZoneDef = {
  tzid: string;
  observances: Observance[];
};

function parseVevent(
  props: Property[],
  zones: Map<string, TimeZoneDef>,
): { ok: true; event: ParsedCalendarEvent } | ParseFailure {
  const uid = propValue(props, 'UID');
  const summary = unescapeText(propValue(props, 'SUMMARY'));
  const sequenceRaw = propValue(props, 'SEQUENCE') || '0';
  const sequence = Number(sequenceRaw);
  if (!Number.isInteger(sequence)) return { ok: false, reason: 'SEQUENCE ungültig' };
  const startProp = props.find((item) => item.name === 'DTSTART');
  if (!startProp) return { ok: false, reason: 'DTSTART fehlt' };
  const start = instant(startProp, zones);
  if (!start.ok) return { ok: false, reason: start.reason.replace('Zeitpunkt', 'DTSTART') };
  const end = endInstant(props, start.value, start.allDay, zones);
  if (!end.ok) return end;
  const lastModifiedProp = props.find((item) => item.name === 'LAST-MODIFIED');
  const lastModified = lastModifiedProp ? instant(lastModifiedProp, zones) : null;
  const recurrenceProp = props.find((item) => item.name === 'RECURRENCE-ID');
  let recurrenceId: Date | null = null;
  if (recurrenceProp) {
    const parsed = instant(recurrenceProp, zones);
    if (!parsed.ok) return { ok: false, reason: 'RECURRENCE-ID ungültig' };
    recurrenceId = parsed.value;
  }
  const exdates: Date[] = [];
  for (const prop of props.filter((item) => item.name === 'EXDATE')) {
    for (const part of prop.value.split(',')) {
      const parsed = instant({ ...prop, value: part.trim() }, zones);
      if (parsed.ok) exdates.push(parsed.value);
    }
  }
  return {
    ok: true,
    event: {
      uid,
      startsAt: start.value,
      endsAt: end.value,
      sequence,
      lastModified: lastModified?.ok ? lastModified.value : null,
      summary,
      allDay: start.allDay,
      status: (propValue(props, 'STATUS') || 'CONFIRMED').toUpperCase(),
      transp: (propValue(props, 'TRANSP') || 'OPAQUE').toUpperCase(),
      rrule: propValue(props, 'RRULE') || null,
      recurrenceId,
      exdates,
      location: unescapeText(propValue(props, 'LOCATION')),
      notes: unescapeText(propValue(props, 'DESCRIPTION')),
    },
  };
}

function endInstant(
  props: Property[],
  startsAt: Date,
  allDay: boolean,
  zones: Map<string, TimeZoneDef>,
): { ok: true; value: Date } | ParseFailure {
  const endProp = props.find((item) => item.name === 'DTEND');
  if (endProp) {
    const end = instant(endProp, zones);
    if (!end.ok) return { ok: false, reason: end.reason.replace('Zeitpunkt', 'DTEND') };
    return { ok: true, value: end.value };
  }
  const duration = props.find((item) => item.name === 'DURATION')?.value;
  if (duration) {
    const ms = durationMs(duration);
    if (ms === null) return { ok: false, reason: 'DURATION ungültig' };
    return { ok: true, value: new Date(startsAt.getTime() + ms) };
  }
  if (allDay) return { ok: true, value: new Date(startsAt.getTime() + 24 * 60 * 60 * 1000) };
  return { ok: true, value: startsAt };
}

function instant(
  prop: Property,
  zones: Map<string, TimeZoneDef>,
): { ok: true; value: Date; allDay: boolean } | ParseFailure {
  if (prop.params.VALUE === 'DATE' || /^\d{8}$/.test(prop.value)) {
    const parts = dateParts(prop.value);
    if (!parts) return { ok: false, reason: 'Zeitpunkt ungültig' };
    const value = zonedInstant({ ...parts, hour: 0, minute: 0, second: 0 }, 'Europe/Berlin');
    if (!value) return { ok: false, reason: 'Zeitpunkt ungültig' };
    return { ok: true, value, allDay: true };
  }
  const match = /^(\d{8})T(\d{6})(Z)?$/.exec(prop.value);
  if (!match) return { ok: false, reason: 'Zeitpunkt ungültig' };
  const day = dateParts(match[1] ?? '');
  const clock = clockParts(match[2] ?? '');
  if (!day || !clock) return { ok: false, reason: 'Zeitpunkt ungültig' };
  const parts = { ...day, ...clock };
  if (match[3] === 'Z' || prop.params.TZID === 'UTC' || prop.params.TZID === 'Etc/UTC') {
    return {
      ok: true,
      allDay: false,
      value: new Date(
        Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second),
      ),
    };
  }
  const tzid = prop.params.TZID?.trim() ?? '';
  if (!tzid) {
    const value = zonedInstant(parts, 'Europe/Berlin');
    if (!value) return { ok: false, reason: 'DTSTART/DTEND ungültig' };
    return { ok: true, value, allDay: false };
  }
  const resolved = resolveZone(tzid, parts, zones);
  if (!resolved.ok) return resolved;
  return { ok: true, value: resolved.value, allDay: false };
}

function resolveZone(
  tzid: string,
  parts: BerlinParts,
  zones: Map<string, TimeZoneDef>,
): { ok: true; value: Date } | ParseFailure {
  const iana = ianaZone(tzid);
  if (iana) {
    const value = zonedInstant(parts, iana);
    if (value) return { ok: true, value };
  }
  const defined = zones.get(tzid) ?? zones.get(stripQuotes(tzid));
  if (defined) {
    const value = fromVtimezone(parts, defined);
    if (value) return { ok: true, value };
  }
  const offset = utcOffsetMinutes(tzid);
  if (offset !== null) {
    return {
      ok: true,
      value: new Date(
        Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second) -
          offset * 60_000,
      ),
    };
  }
  return { ok: false, reason: `unbekannte Zeitzone „${tzid}“` };
}

function ianaZone(tzid: string): string | null {
  const raw = stripQuotes(tzid);
  const mozilla =
    /(?:^|\/)((?:Africa|America|Antarctica|Arctic|Asia|Atlantic|Australia|Europe|Indian|Pacific|Etc)\/[A-Za-z0-9_+-]+)$/.exec(
      raw,
    );
  const candidate = mozilla?.[1] ?? raw;
  if (isIana(candidate)) return candidate;
  return displayZoneToIana(raw);
}

function isIana(name: string): boolean {
  try {
    new Intl.DateTimeFormat('en-GB', { timeZone: name }).format(new Date());
    return true;
  } catch {
    return false;
  }
}

function utcOffsetMinutes(tzid: string): number | null {
  const match = /\(UTC([+-])(\d{2}):(\d{2})\)/i.exec(tzid);
  if (!match) return null;
  const sign = match[1] === '-' ? -1 : 1;
  return sign * (Number(match[2]) * 60 + Number(match[3]));
}

function fromVtimezone(parts: BerlinParts, zone: TimeZoneDef): Date | null {
  const offset = observanceOffset(parts, zone);
  if (offset === null) return null;
  return new Date(
    Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second) -
      offset * 60_000,
  );
}

function observanceOffset(parts: BerlinParts, zone: TimeZoneDef): number | null {
  if (zone.observances.length === 0) return null;
  if (zone.observances.length === 1) return zone.observances[0]?.offsetToMinutes ?? null;
  const stamp = Date.UTC(
    parts.year,
    parts.month - 1,
    parts.day,
    parts.hour,
    parts.minute,
    parts.second,
  );
  let chosen = zone.observances[0] ?? null;
  for (const observance of zone.observances) {
    const start = observanceStart(observance, parts.year);
    if (start !== null && start <= stamp) {
      if (!chosen || (observanceStart(chosen, parts.year) ?? 0) <= start) chosen = observance;
    }
  }
  return chosen?.offsetToMinutes ?? null;
}

function observanceStart(observance: Observance, year: number): number | null {
  if (observance.rrule) {
    const yearly = yearlyOnset(observance.rrule, year, observance.startsAt);
    if (yearly !== null) return yearly;
  }
  return observance.startsAt?.getTime() ?? null;
}

function yearlyOnset(rrule: string, year: number, fallback: Date | null): number | null {
  const fields = rruleFields(rrule);
  if ((fields.FREQ ?? '').toUpperCase() !== 'YEARLY') return fallback?.getTime() ?? null;
  const month = Number(fields.BYMONTH ?? (fallback ? fallback.getUTCMonth() + 1 : 1));
  const byday = fields.BYDAY ?? '';
  const hour = fallback?.getUTCHours() ?? 0;
  const minute = fallback?.getUTCMinutes() ?? 0;
  const second = fallback?.getUTCSeconds() ?? 0;
  if (byday) {
    const match = /^(-?\d)?(SU|MO|TU|WE|TH|FR|SA)$/.exec(byday);
    if (!match) return null;
    const weekday = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'].indexOf(match[2] ?? '');
    const nth = match[1] ? Number(match[1]) : 1;
    const day = nthWeekday(year, month, weekday, nth);
    if (day === null) return null;
    return Date.UTC(year, month - 1, day, hour, minute, second);
  }
  const day = fallback?.getUTCDate() ?? 1;
  return Date.UTC(year, month - 1, day, hour, minute, second);
}

function nthWeekday(year: number, month: number, weekday: number, nth: number): number | null {
  if (nth === 0) return null;
  if (nth > 0) {
    const first = new Date(Date.UTC(year, month - 1, 1)).getUTCDay();
    const day = 1 + ((weekday - first + 7) % 7) + (nth - 1) * 7;
    const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
    return day <= last ? day : null;
  }
  const lastDate = new Date(Date.UTC(year, month, 0));
  const last = lastDate.getUTCDate();
  const lastWeekday = lastDate.getUTCDay();
  const day = last - ((lastWeekday - weekday + 7) % 7) + (nth + 1) * 7;
  return day >= 1 ? day : null;
}

function rruleFields(value: string): Record<string, string> {
  const fields: Record<string, string> = {};
  for (const part of value.split(';')) {
    const eq = part.indexOf('=');
    if (eq <= 0) continue;
    fields[part.slice(0, eq).toUpperCase()] = part.slice(eq + 1);
  }
  return fields;
}

function readTimezones(lines: string[]): Map<string, TimeZoneDef> {
  const zones = new Map<string, TimeZoneDef>();
  let current: TimeZoneDef | null = null;
  let observance: Observance | null = null;
  let depth = 0;
  for (const line of lines) {
    const upper = line.toUpperCase();
    if (upper === 'BEGIN:VTIMEZONE') {
      current = { tzid: '', observances: [] };
      depth = 1;
      continue;
    }
    if (!current) continue;
    if (upper.startsWith('BEGIN:')) {
      depth += 1;
      if (upper === 'BEGIN:STANDARD' || upper === 'BEGIN:DAYLIGHT') {
        observance = {
          kind: upper === 'BEGIN:DAYLIGHT' ? 'DAYLIGHT' : 'STANDARD',
          startsAt: null,
          offsetToMinutes: 0,
          rrule: null,
        };
      }
      continue;
    }
    if (upper.startsWith('END:')) {
      if ((upper === 'END:STANDARD' || upper === 'END:DAYLIGHT') && observance) {
        current.observances.push(observance);
        observance = null;
      }
      depth -= 1;
      if (upper === 'END:VTIMEZONE' || depth <= 0) {
        if (current.tzid) zones.set(current.tzid, current);
        current = null;
        depth = 0;
      }
      continue;
    }
    const parsed = property(line);
    if (!parsed) continue;
    if (!observance && parsed.name === 'TZID') current.tzid = stripQuotes(parsed.value);
    if (observance && parsed.name === 'TZOFFSETTO') {
      observance.offsetToMinutes = offsetMinutes(parsed.value) ?? 0;
    }
    if (observance && parsed.name === 'DTSTART') {
      const match = /^(\d{8})T(\d{6})/.exec(parsed.value);
      if (match) {
        const day = dateParts(match[1] ?? '');
        const clock = clockParts(match[2] ?? '');
        if (day && clock) {
          observance.startsAt = new Date(
            Date.UTC(day.year, day.month - 1, day.day, clock.hour, clock.minute, clock.second),
          );
        }
      }
    }
    if (observance && parsed.name === 'RRULE') observance.rrule = parsed.value;
  }
  return zones;
}

function offsetMinutes(value: string): number | null {
  const match = /^([+-])(\d{2})(\d{2})$/.exec(value.trim());
  if (!match) return null;
  const sign = match[1] === '-' ? -1 : 1;
  return sign * (Number(match[2]) * 60 + Number(match[3]));
}

function veventBlocks(lines: string[]): Property[][] {
  const blocks: Property[][] = [];
  let current: Property[] | null = null;
  let depth = 0;
  for (const line of lines) {
    const upper = line.toUpperCase();
    if (upper === 'BEGIN:VEVENT') {
      current = [];
      depth = 1;
      continue;
    }
    if (!current) continue;
    if (upper.startsWith('BEGIN:')) {
      depth += 1;
      continue;
    }
    if (upper.startsWith('END:')) {
      depth -= 1;
      if (upper === 'END:VEVENT' || depth <= 0) {
        blocks.push(current);
        current = null;
        depth = 0;
      }
      continue;
    }
    if (depth !== 1) continue;
    const parsed = property(line);
    if (parsed) current.push(parsed);
  }
  return blocks;
}

function unfold(body: string): string[] {
  const unfolded: string[] = [];
  for (const line of body.split(/\r?\n/)) {
    if (line.startsWith(' ') || line.startsWith('\t')) {
      const last = unfolded.length - 1;
      if (last >= 0) unfolded[last] = `${unfolded[last]}${line.slice(1)}`;
      continue;
    }
    if (line.length > 0) unfolded.push(line);
  }
  return unfolded;
}

function property(line: string): Property | null {
  const colon = valueColon(line);
  if (colon <= 0) return null;
  const left = line.slice(0, colon);
  const value = line.slice(colon + 1);
  const parts = splitParams(left);
  const name = parts[0];
  if (!name) return null;
  const params: Record<string, string> = {};
  for (const raw of parts.slice(1)) {
    const eq = raw.indexOf('=');
    if (eq <= 0) continue;
    params[raw.slice(0, eq).toUpperCase()] = stripQuotes(raw.slice(eq + 1));
  }
  return { name: name.toUpperCase(), params, value };
}

function valueColon(line: string): number {
  let quoted = false;
  for (let index = 0; index < line.length; index += 1) {
    const char = line[index];
    if (char === '"') quoted = !quoted;
    if (char === ':' && !quoted) return index;
  }
  return -1;
}

function splitParams(left: string): string[] {
  const parts: string[] = [];
  let current = '';
  let quoted = false;
  for (const char of left) {
    if (char === '"') quoted = !quoted;
    if (char === ';' && !quoted) {
      parts.push(current);
      current = '';
      continue;
    }
    current += char;
  }
  parts.push(current);
  return parts;
}

function stripQuotes(value: string): string {
  return value.replace(/^"|"$/g, '');
}

function stripBom(value: string): string {
  return value.charCodeAt(0) === 0xfeff ? value.slice(1) : value;
}

function propValue(props: Property[], name: string): string {
  return props.find((item) => item.name === name)?.value ?? '';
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
  const match = /^[+-]?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(
    value.trim(),
  );
  if (!match) return null;
  const weeks = Number(match[1] ?? 0);
  const days = Number(match[2] ?? 0);
  const hours = Number(match[3] ?? 0);
  const minutes = Number(match[4] ?? 0);
  const seconds = Number(match[5] ?? 0);
  if (![weeks, days, hours, minutes, seconds].every(Number.isInteger)) return null;
  const sign = value.trim().startsWith('-') ? -1 : 1;
  return sign * ((((weeks * 7 + days) * 24 + hours) * 60 + minutes) * 60 + seconds) * 1000;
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
