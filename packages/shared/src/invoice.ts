export const INVOICE_PAGE_SIZE = 30;
export const INVOICE_TITLE_MAX = 200;
export const INVOICE_VAT_PERCENT = 19;
/** Höchstlänge einer Sitzungsnotiz (20 000) und 10 000 Zeichen Reserve für Kopfzeile und Umwandlung. */
export const INVOICE_LINE_TEXT_MAX = 30_000;

export const REMINDER_STATUSES = [
  { key: 'open', label: 'offen' },
  { key: 'sent', label: 'gesendet' },
  { key: 'done', label: 'erledigt' },
] as const;

export type ReminderStatus = (typeof REMINDER_STATUSES)[number]['key'];

export function reminderStatusLabel(key: string): string {
  return REMINDER_STATUSES.find((item) => item.key === key)?.label ?? key;
}

/** Angezeigter Erinnerungsstand. Bei einer bezahlten Rechnung gilt die Erinnerung als erledigt. */
export function shownReminderStatus(invoice: {
  paymentStatus: string;
  reminderStatus: ReminderStatus;
}): ReminderStatus {
  return invoice.paymentStatus === 'paid' ? 'done' : invoice.reminderStatus;
}

export const PAYMENT_STATUSES = [
  { key: 'open', label: 'offen' },
  { key: 'paid', label: 'bezahlt' },
] as const;

export type PaymentStatus = (typeof PAYMENT_STATUSES)[number]['key'];

export function paymentStatusLabel(key: string): string {
  return PAYMENT_STATUSES.find((item) => item.key === key)?.label ?? key;
}

export const INVOICE_CANCELLATION_REASON_MAX = 500;

/** `cancelled`: storniertes Original. `cancellation`: die Stornorechnung selbst. */
export const CANCELLATION_STATUSES = [
  { key: 'cancelled', label: 'storniert' },
  { key: 'cancellation', label: 'Stornorechnung' },
] as const;

export type CancellationStatus = (typeof CANCELLATION_STATUSES)[number]['key'];

export type InvoiceStatusFilter = PaymentStatus | CancellationStatus;

export function isInvoiceStatusFilter(
  value: string | null | undefined,
): value is InvoiceStatusFilter {
  return [...PAYMENT_STATUSES, ...CANCELLATION_STATUSES].some((item) => item.key === value);
}

export function cancellationStatusLabel(key: CancellationStatus): string {
  return CANCELLATION_STATUSES.find((item) => item.key === key)?.label ?? key;
}

const RECIPIENT_EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Gültige Empfängeradresse einer Rechnungsmail oder null. */
export function invoiceRecipient(email: string): string | null {
  const trimmed = email.trim();
  return trimmed.length <= 255 && RECIPIENT_EMAIL.test(trimmed) ? trimmed : null;
}

/** Ausstellung, Stornierung und Erinnerung. Der Assistent sieht Rechnungen und stellt sie nicht aus. */
export function canIssueInvoices(role: string): boolean {
  return role === 'administrator' || role === 'heilpraktiker';
}

/** Praxis auf der Rechnung. Leere optionale Felder sind "". */
export interface InvoicePractice {
  name: string;
  street: string;
  postalCode: string;
  city: string;
  email: string;
  phone: string;
}

export interface InvoicePartyPatient {
  name: string;
  salutation: string;
  street: string;
  houseNumber: string;
  postalCode: string;
  city: string;
  email: string;
}

export interface InvoiceParties {
  practice: InvoicePractice;
  patient: InvoicePartyPatient;
}

export interface InvoiceSettings {
  smallBusiness: boolean;
  allowPositionVat: boolean;
  zugferdEnabled: boolean;
  paymentTermDays: number;
  accountHolder: string;
  iban: string;
  bic: string;
  vatId: string;
  numberPattern: string;
  numberStart: number;
  fontId: number | null;
  sessionBillingMode: 'flat' | 'time';
  defaultSessionPrice: string | null;
  defaultHourlyRate: string | null;
}

export interface InvoiceSettingsView extends InvoiceSettings {
  fonts: import('./fonts').PracticeFontInfo[];
}

export interface InvoiceLineRecord {
  id: number;
  position: number;
  text: string;
  /** False bei Positionen, die vor der Einführung von Markdown ausgestellt wurden. */
  textMarkdown: boolean;
  quantity: string;
  unit: string;
  unitPrice: string;
  vat: boolean;
  lineNet: string;
  sessionNoteId: number | null;
  /** Sitzung, deren Zuordnung durch eine Stornierung gelöst wurde. */
  cancelledSessionNoteId: number | null;
  billingMode: 'flat' | 'time' | null;
  durationMinutes: number | null;
}

export interface InvoiceTotals {
  exemptNet: string;
  taxableNet: string;
  vatAmount: string;
  grossAmount: string;
}

export interface InvoiceListItem {
  id: number;
  number: string;
  patientId: number;
  patientName: string;
  title: string;
  issuedOn: string;
  dueOn: string;
  grossAmount: string;
  reminderStatus: ReminderStatus;
  paymentStatus: PaymentStatus;
  paidOn: string | null;
  cancellationStatus: CancellationStatus | null;
}

export interface InvoiceListResponse {
  items: InvoiceListItem[];
  total: number;
  /** Bruttosumme aller Treffer ohne stornierte Rechnungen und Stornorechnungen. */
  sumAmount: string;
  /** Zahl der Treffer, die nicht in die Summe eingehen. */
  excludedCount: number;
  page: number;
  pageSize: number;
}

export interface InvoiceLink {
  id: number;
  number: string;
  issuedOn: string;
}

export interface InvoiceDetail {
  id: number;
  number: string;
  patientId: number;
  patientName: string;
  title: string;
  issuedOn: string;
  dueOn: string;
  reminderStatus: ReminderStatus;
  paymentStatus: PaymentStatus;
  paidOn: string | null;
  cancellationStatus: CancellationStatus | null;
  /** Am Original die Stornorechnung, an der Stornorechnung das Original. */
  cancellationLink: InvoiceLink | null;
  cancellationReason: string | null;
  parties: InvoiceParties;
  lines: InvoiceLineRecord[];
  totals: InvoiceTotals;
  smallBusiness: boolean;
  taxNote: string;
  /** Aktuelle E-Mail-Adresse des Patienten, an die Mails gehen. Null ohne gültige Adresse. */
  recipientEmail: string | null;
  /** Zeitpunkt der letzten Rechnungs- oder Storno-Mail. */
  lastSentAt: string | null;
  /** Pfad ohne Host, zum Beispiel `/rechnung/…`. */
  downloadPath: string;
  /** Vollständige Adresse für den Patienten. */
  downloadUrl: string;
}

export interface InvoiceSetup {
  practice: InvoicePractice;
  settings: InvoiceSettings;
  canIssue: boolean;
}

/** Sitzung, die noch in eine Rechnung übernommen werden kann. */
export interface BillableSession {
  id: number;
  date: string;
  durationMinutes: number;
  /** Kurzer einzeiliger Auszug des Sitzungsinhalts ohne Markdown-Syntax. */
  excerpt: string;
  text: string;
  quantity: string;
  unit: string;
}
