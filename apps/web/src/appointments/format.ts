import {
  appointmentCancelByLabel,
  appointmentStatusLabel,
  type AppointmentAuditChange,
} from '@hp/shared';

const fieldOrder = [
  'patientId',
  'title',
  'startsAt',
  'endsAt',
  'location',
  'notes',
  'status',
  'proposedStartsAt',
  'proposedEndsAt',
  'cancelledBy',
  'cancelReason',
] as const;

const fieldLabels: Record<(typeof fieldOrder)[number], string> = {
  patientId: 'Patient',
  title: 'Titel',
  startsAt: 'Beginn',
  endsAt: 'Ende',
  location: 'Ort',
  notes: 'Notiz',
  status: 'Status',
  proposedStartsAt: 'Vorschlag Beginn',
  proposedEndsAt: 'Vorschlag Ende',
  cancelledBy: 'Absage',
  cancelReason: 'Grund der Absage',
};

export function formatBerlinDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat('de-DE', {
    timeZone: 'Europe/Berlin',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

const WEEKDAY_NAMES = [
  'Sonntag',
  'Montag',
  'Dienstag',
  'Mittwoch',
  'Donnerstag',
  'Freitag',
  'Samstag',
];

/** Kalendertag mit Wochentag, etwa „Montag, 18.01.2027“. */
export function formatWeekdayDate(isoDate: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  if (!match) return isoDate;
  const [, year, month, day] = match;
  const weekday = WEEKDAY_NAMES[new Date(`${isoDate}T00:00:00Z`).getUTCDay()];
  return weekday ? `${weekday}, ${day}.${month}.${year}` : isoDate;
}

/** Kopfzeile des Kalenders: in der Tagesansicht der gewählte Tag, sonst die Woche. */
export function calendarCaption(
  view: 'week' | 'day',
  week: number,
  monday: string | null,
  sunday: string | null,
  day: string | null,
): string {
  if (view === 'day' && day) return formatWeekdayDate(day);
  const german = (isoDate: string) => isoDate.split('-').reverse().join('.');
  return monday && sunday ? `KW ${week} · ${german(monday)}–${german(sunday)}` : `KW ${week}`;
}

export function formatAppointmentTimeRange(startsAt: string, endsAt: string): string {
  return `${formatBerlinTime(startsAt)}–${formatBerlinTime(endsAt)}`;
}

export function formatAppointmentRange(startsAt: string, endsAt: string): string {
  return `${formatBerlinDateTime(startsAt)}–${formatBerlinTime(endsAt)}`;
}

export function toBerlinInput(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Berlin',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);
  const bag: Record<string, string> = {};
  for (const part of parts) bag[part.type] = part.value;
  const hour = bag.hour === '24' ? '00' : bag.hour;
  return `${bag.year}-${bag.month}-${bag.day}T${hour}:${bag.minute}`;
}

export function auditLines(event: AppointmentAuditChange): string[] {
  if (!event.before && event.after) return ['Termin angelegt'];
  const present = new Set([...Object.keys(event.before ?? {}), ...Object.keys(event.after ?? {})]);
  const lines = fieldOrder
    .filter((key) => present.has(key) && !sameAuditValue(event.before?.[key], event.after?.[key]))
    .map(
      (key) =>
        `${fieldLabels[key]}: ${show(key, event.before?.[key])} → ${show(key, event.after?.[key])}`,
    );
  // Nur „Zur Kenntnis nehmen“ schreibt einen Eintrag ohne Feldänderung im Status extern gelöscht.
  if (lines.length === 0 && event.after?.status === 'externally_deleted') {
    return ['Externe Löschung zur Kenntnis genommen'];
  }
  return lines;
}

export function formatBerlinTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat('de-DE', {
    timeZone: 'Europe/Berlin',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

function sameAuditValue(
  left: string | null | undefined,
  right: string | null | undefined,
): boolean {
  return emptyAuditValue(left) && emptyAuditValue(right) ? true : left === right;
}

function emptyAuditValue(value: string | null | undefined): boolean {
  return value === undefined || value === null || value === '';
}

function show(key: string, value: string | null | undefined): string {
  if (value === undefined || value === null || value === '') return '—';
  if (key === 'status') return appointmentStatusLabel(value);
  if (key === 'cancelledBy') return appointmentCancelByLabel(value);
  if (
    key.endsWith('At') ||
    key.endsWith('startsAt') ||
    key.endsWith('endsAt') ||
    key.includes('Starts') ||
    key.includes('Ends')
  ) {
    return formatBerlinDateTime(value);
  }
  return value;
}
