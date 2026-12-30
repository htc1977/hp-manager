import {
  addCalendarDays,
  canIssueInvoices,
  todayInBerlin,
  type PatientAuditChange,
  type PatientDetail,
} from '@hp/shared';
import { CREATE_LABELS } from '../components/labels';

export type QuickAction = { label: string; to: string; disabled: boolean };

/** Schnellaktionen der Übersicht. Bei vorgemerkter Löschung gibt es keine. */
export function quickActions(
  patient: Pick<PatientDetail, 'id' | 'active' | 'deletion'>,
  role: string | undefined,
): QuickAction[] {
  if (patient.deletion) return [];
  const actions: QuickAction[] = [
    {
      label: CREATE_LABELS.appointment,
      to: `/termine/neu?patientId=${patient.id}`,
      disabled: !patient.active,
    },
    { label: CREATE_LABELS.session, to: `/patienten/${patient.id}/sitzungen/neu`, disabled: false },
  ];
  const invoice = invoiceAction(patient, role);
  if (invoice) actions.push(invoice);
  return actions;
}

export function invoiceAction(
  patient: Pick<PatientDetail, 'id' | 'active' | 'deletion'>,
  role: string | undefined,
): QuickAction | null {
  if (patient.deletion || !role || !canIssueInvoices(role)) return null;
  return {
    label: CREATE_LABELS.invoice,
    to: `/rechnungen/neu?patientId=${patient.id}`,
    disabled: !patient.active,
  };
}

export function inactiveHint(actions: readonly QuickAction[]): string | null {
  const blocked = actions.filter((action) => action.disabled).map((action) => action.label);
  if (blocked.length === 0) return null;
  return blocked.length === 1
    ? `Der Patient ist inaktiv. „${blocked[0]}“ ist erst nach dem Aktivieren möglich.`
    : `Der Patient ist inaktiv. ${blocked.map((label) => `„${label}“`).join(' und ')} sind erst nach dem Aktivieren möglich.`;
}

export const APPOINTMENT_RANGES = ['upcoming', 'past', 'all'] as const;
export type AppointmentRange = (typeof APPOINTMENT_RANGES)[number];

export const APPOINTMENT_RANGE_LABELS: Record<AppointmentRange, string> = {
  upcoming: 'Kommende',
  past: 'Vergangene',
  all: 'Alle',
};

/** Abfrage der Terminliste eines Patienten. Ohne Angabe liefert die API Termine ab heute. */
export function patientAppointmentsPath(
  patientId: number,
  range: AppointmentRange,
  page: number,
  today = todayInBerlin(),
): string {
  const query = new URLSearchParams({ patientId: String(patientId), page: String(page) });
  if (range !== 'upcoming') {
    query.set('upcoming', 'false');
    query.set('dir', 'desc');
  }
  if (range === 'past') query.set('to', addCalendarDays(today, -1) ?? today);
  return `/api/appointments?${query}`;
}

export const AUDIT_PAGE_SIZE = 20;

export type AuditDay = { day: string; events: PatientAuditChange[] };

/** Eine Seite des Protokolls, nach Kalendertag in Europe/Berlin gruppiert. */
export function auditPage(
  events: readonly PatientAuditChange[],
  showAccess: boolean,
  requested: number,
): { page: number; total: number; days: AuditDay[] } {
  const visible = showAccess ? events : events.filter((event) => event.kind !== 'access');
  const pages = Math.max(1, Math.ceil(visible.length / AUDIT_PAGE_SIZE));
  const page = Math.min(Math.max(1, requested), pages);
  const days: AuditDay[] = [];
  for (const event of visible.slice((page - 1) * AUDIT_PAGE_SIZE, page * AUDIT_PAGE_SIZE)) {
    const day = todayInBerlin(new Date(event.at));
    const last = days.at(-1);
    if (last?.day === day) last.events.push(event);
    else days.push({ day, events: [event] });
  }
  return { page, total: visible.length, days };
}

/** Auswahl, in der der letzte Termin steht. Liegt er heute, zeigt „Alle“ ihn. */
export function previousRange(
  startsAt: string | undefined,
  today = todayInBerlin(),
): AppointmentRange {
  return startsAt && todayInBerlin(new Date(startsAt)) >= today ? 'all' : 'past';
}
