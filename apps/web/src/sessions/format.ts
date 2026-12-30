import { sessionBillingLabel, type SessionAuditChange, type SessionAuditValue } from '@hp/shared';
import { formatGermanDate } from '../patients/format';

const fieldOrder = [
  'date',
  'durationMinutes',
  'startsAt',
  'endsAt',
  'billingStatus',
  'invoiceNumber',
  'patientId',
  'content',
] as const;

const fieldLabels: Record<(typeof fieldOrder)[number], string> = {
  date: 'Datum',
  durationMinutes: 'Dauer',
  startsAt: 'Start',
  endsAt: 'Ende',
  billingStatus: 'Abrechnung',
  invoiceNumber: 'Rechnung',
  patientId: 'Patient',
  content: 'Inhalt',
};

export function formatSessionTiming(session: {
  durationMinutes: number | null;
  startsAt: string | null;
  endsAt: string | null;
}): string {
  if (session.startsAt && session.endsAt) {
    const minutes = session.durationMinutes === null ? '' : ` (${session.durationMinutes} Min.)`;
    return `${session.startsAt}–${session.endsAt}${minutes}`;
  }
  if (session.durationMinutes !== null) return `${session.durationMinutes} Min.`;
  return '—';
}

export function sessionAuditLines(event: SessionAuditChange): string[] {
  if (!event.before && event.after) return ['Sitzung angelegt'];
  if (event.before && !event.after) return ['Sitzung gelöscht'];
  const present = new Set([...Object.keys(event.before ?? {}), ...Object.keys(event.after ?? {})]);
  const lines = fieldOrder
    .filter((key) => present.has(key))
    .map((key) => {
      if (key === 'content') return 'Inhalt geändert';
      if (key === 'invoiceNumber') {
        return `Rechnung ${showField(key, event.before?.[key])} storniert`;
      }
      return `${fieldLabels[key]}: ${showField(key, event.before?.[key])} → ${showField(key, event.after?.[key])}`;
    });
  return lines.length > 0 ? lines : ['Änderung'];
}

function showField(key: string, value: SessionAuditValue | undefined): string {
  if (value === undefined || value === null || value === '') return '—';
  if (typeof value === 'boolean') return value ? 'ja' : 'nein';
  if (key === 'date' && typeof value === 'string') return formatGermanDate(value);
  if (key === 'durationMinutes') return `${value} Min.`;
  if (key === 'billingStatus' && typeof value === 'string') return sessionBillingLabel(value);
  return String(value);
}
