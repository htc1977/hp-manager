import {
  cancellationStatusLabel,
  paymentStatusLabel,
  reminderStatusLabel,
  shownReminderStatus,
  type CancellationStatus,
  type InvoiceListResponse,
  type InvoiceStatusFilter,
  type PaymentStatus,
  type ReminderStatus,
} from '@hp/shared';
import { formatGermanTimestamp } from '../patients/format';
import { formatMoney } from './format';

export type StatusBadge = {
  label: string;
  tone: 'good' | 'warn' | 'bad' | 'info' | 'neutral';
  title?: string;
};

type Status = {
  paymentStatus: PaymentStatus;
  reminderStatus: ReminderStatus;
  cancellationStatus: CancellationStatus | null;
};

export function capitalize(label: string): string {
  return label.charAt(0).toUpperCase() + label.slice(1);
}

export function paymentBadge(status: PaymentStatus): StatusBadge {
  return {
    label: capitalize(paymentStatusLabel(status)),
    tone: status === 'paid' ? 'good' : 'warn',
  };
}

export function cancellationBadge(status: CancellationStatus, short = false): StatusBadge {
  const label = capitalize(cancellationStatusLabel(status));
  if (status === 'cancelled') return { label, tone: 'bad' };
  return short ? { label: 'Storno', tone: 'info', title: label } : { label, tone: 'info' };
}

/** Inhalt der Spalte „Zahlung“ in der Liste. */
export function listPaymentBadge(invoice: Status): StatusBadge {
  return invoice.cancellationStatus
    ? cancellationBadge(invoice.cancellationStatus, true)
    : paymentBadge(invoice.paymentStatus);
}

const REMINDER_TONES: Record<ReminderStatus, StatusBadge['tone']> = {
  open: 'neutral',
  sent: 'info',
  done: 'good',
};

/** Null, wenn die Erinnerung wegen einer Stornierung entfällt. */
export function reminderBadge(invoice: Status): StatusBadge | null {
  if (invoice.cancellationStatus) return null;
  const shown = shownReminderStatus(invoice);
  return { label: capitalize(reminderStatusLabel(shown)), tone: REMINDER_TONES[shown] };
}

export function deliveryText(lastSentAt: string | null): string {
  return lastSentAt
    ? `Per E-Mail gesendet am ${formatGermanTimestamp(lastSentAt)}`
    : 'Nicht per E-Mail gesendet';
}

export type InvoiceFilters = {
  patientId: string;
  q: string;
  payment: InvoiceStatusFilter | 'all';
  reminder: ReminderStatus | 'all';
  from: string;
  to: string;
};

export function hasActiveFilters(filters: InvoiceFilters): boolean {
  return (
    filters.patientId !== '' ||
    filters.q.trim() !== '' ||
    filters.payment !== 'all' ||
    filters.reminder !== 'all' ||
    filters.from !== '' ||
    filters.to !== ''
  );
}

export function listSummary(
  list: Pick<InvoiceListResponse, 'total' | 'sumAmount' | 'excludedCount'>,
): { count: string; sum: string; note: string | null } {
  return {
    count: list.total === 1 ? '1 Rechnung' : `${list.total} Rechnungen`,
    sum: formatMoney(list.sumAmount),
    note: list.excludedCount > 0 ? 'ohne stornierte Rechnungen und Stornorechnungen' : null,
  };
}
