export const INVOICE_PAGE_SIZE = 30;
export const INVOICE_TITLE_MAX = 200;
export const INVOICE_VAT_PERCENT = 19;

export const REMINDER_STATUSES = [
  { key: 'open', label: 'offen' },
  { key: 'sent', label: 'gesendet' },
  { key: 'done', label: 'erledigt' },
] as const;

export type ReminderStatus = (typeof REMINDER_STATUSES)[number]['key'];

export function reminderStatusLabel(key: string): string {
  return REMINDER_STATUSES.find((item) => item.key === key)?.label ?? key;
}

export const PAYMENT_STATUSES = [
  { key: 'open', label: 'offen' },
  { key: 'paid', label: 'bezahlt' },
] as const;

export type PaymentStatus = (typeof PAYMENT_STATUSES)[number]['key'];

export function paymentStatusLabel(key: string): string {
  return PAYMENT_STATUSES.find((item) => item.key === key)?.label ?? key;
}

/** Ausstellung und Erinnerung. Der Assistent sieht Rechnungen und stellt sie nicht aus. */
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
  quantity: string;
  unit: string;
  unitPrice: string;
  vat: boolean;
  lineNet: string;
  sessionNoteId: number | null;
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
}

export interface InvoiceListResponse {
  items: InvoiceListItem[];
  total: number;
  page: number;
  pageSize: number;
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
  parties: InvoiceParties;
  lines: InvoiceLineRecord[];
  totals: InvoiceTotals;
  smallBusiness: boolean;
  taxNote: string;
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
  text: string;
  quantity: string;
  unit: string;
}
