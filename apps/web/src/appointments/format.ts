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

function formatBerlinTime(iso: string): string {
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
