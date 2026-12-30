import {
  sessionBillingLabel,
  type SessionAuditChange,
  type SessionAuditValue,
  type SessionDetail,
} from '@hp/shared';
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

export const SELECTION_HINT = 'Zuerst eine oder mehrere Sitzungen eines Patienten auswählen';

export function newInvoicePath(patientId: number, sessionIds: readonly number[]): string {
  return `/rechnungen/neu?patientId=${patientId}&sessions=${sessionIds.join(',')}`;
}

/** Weg zur Rechnungserstellung aus einer offenen Sitzung. */
export function sessionInvoicePath(
  session: Pick<SessionDetail, 'id' | 'patientId' | 'billingStatus' | 'invoice'>,
  canIssue: boolean,
): string | null {
  if (!canIssue || session.billingStatus !== 'unbilled' || session.invoice) return null;
  return newInvoicePath(session.patientId, [session.id]);
}

export type SessionAuditLine = {
  text: string;
  /** Folgt auf `text`, danach `suffix`. */
  invoice?: { number: string; id: number | null };
  suffix?: string;
};

export function sessionAuditLines(event: SessionAuditChange): SessionAuditLine[] {
  if (!event.before && event.after) return [{ text: 'Sitzung angelegt' }];
  if (event.before && !event.after) return [{ text: 'Sitzung gelöscht' }];
  const present = new Set([...Object.keys(event.before ?? {}), ...Object.keys(event.after ?? {})]);
  const lines = fieldOrder
    .filter((key) => present.has(key))
    .map((key): SessionAuditLine => {
      if (key === 'content') return { text: 'Inhalt geändert' };
      if (key === 'invoiceNumber') {
        const issued = event.after?.[key];
        const number = showField(key, issued ?? event.before?.[key]);
        return {
          text: issued ? 'Abgerechnet mit Rechnung ' : 'Rechnung ',
          invoice: { number, id: event.invoiceId ?? null },
          suffix: issued ? '' : ' storniert',
        };
      }
      return {
        text: `${fieldLabels[key]}: ${showField(key, event.before?.[key])} → ${showField(key, event.after?.[key])}`,
      };
    });
  return lines.length > 0 ? lines : [{ text: 'Änderung' }];
}

function showField(key: string, value: SessionAuditValue | undefined): string {
  if (value === undefined || value === null || value === '') return '—';
  if (typeof value === 'boolean') return value ? 'ja' : 'nein';
  if (key === 'date' && typeof value === 'string') return formatGermanDate(value);
  if (key === 'durationMinutes') return `${value} Min.`;
  if (key === 'billingStatus' && typeof value === 'string') return sessionBillingLabel(value);
  return String(value);
}
