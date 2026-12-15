import {
  CONSENT_DECISIONS,
  CONSENT_SUBJECT_MAX,
  CONSENT_VERSION_MAX,
  DEFAULT_RETENTION_DAYS,
  DEFAULT_WEEKLY_CAPACITY_MINUTES,
  MAX_RETENTION_DAYS,
  MAX_WEEKLY_CAPACITY_MINUTES,
  MIN_RETENTION_DAYS,
  MIN_WEEKLY_CAPACITY_MINUTES,
  PROCESSOR_NAME_MAX,
  PROCESSOR_NOTES_MAX,
  PROCESSOR_PURPOSE_MAX,
  type ConsentDecision,
  type PrivacySettings,
} from '@hp/shared';
import { isCalendarDate } from '../patients/patient-rules';

export const PENDING_DELETION = 'Für diesen Patienten ist eine Löschung vorgemerkt.';

const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

export function addCalendarDays(isoDate: string, days: number): string {
  const match = DATE.exec(isoDate);
  if (!match || !Number.isInteger(days)) throw new Error('Kein Kalenderdatum');
  const cursor = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  cursor.setUTCDate(cursor.getUTCDate() + days);
  const year = cursor.getUTCFullYear();
  const month = String(cursor.getUTCMonth() + 1).padStart(2, '0');
  const day = String(cursor.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function consentError(input: {
  subject: string;
  version: string;
  decision: string;
}): string | null {
  const subject = input.subject.trim();
  if (subject.length < 1 || subject.length > CONSENT_SUBJECT_MAX) {
    return subject.length < 1 ? 'Der Betreff fehlt.' : 'Der Betreff ist zu lang.';
  }
  const version = input.version.trim();
  if (version.length < 1 || version.length > CONSENT_VERSION_MAX) {
    return version.length < 1 ? 'Die Version fehlt.' : 'Die Version ist zu lang.';
  }
  if (!CONSENT_DECISIONS.some((item) => item.key === input.decision)) {
    return 'Die Entscheidung ist ungültig.';
  }
  return null;
}

export function isConsentDecision(value: string): value is ConsentDecision {
  return CONSENT_DECISIONS.some((item) => item.key === value);
}

export function privacySettingsError(input: PrivacySettings): string | null {
  if (
    !Number.isInteger(input.retentionDays) ||
    input.retentionDays < MIN_RETENTION_DAYS ||
    input.retentionDays > MAX_RETENTION_DAYS
  ) {
    return `Die Aufbewahrung liegt zwischen ${MIN_RETENTION_DAYS} und ${MAX_RETENTION_DAYS} Tagen.`;
  }
  if (
    !Number.isInteger(input.weeklyCapacityMinutes) ||
    input.weeklyCapacityMinutes < MIN_WEEKLY_CAPACITY_MINUTES ||
    input.weeklyCapacityMinutes > MAX_WEEKLY_CAPACITY_MINUTES
  ) {
    return `Die Wochenkapazität liegt zwischen ${MIN_WEEKLY_CAPACITY_MINUTES} und ${MAX_WEEKLY_CAPACITY_MINUTES} Minuten.`;
  }
  return null;
}

export function defaultPrivacySettings(): PrivacySettings {
  return {
    retentionDays: DEFAULT_RETENTION_DAYS,
    weeklyCapacityMinutes: DEFAULT_WEEKLY_CAPACITY_MINUTES,
  };
}

export function processorError(input: {
  name: string;
  purpose: string;
  contractedOn: string;
  notes: string;
}): string | null {
  const name = input.name.trim();
  if (name.length < 1 || name.length > PROCESSOR_NAME_MAX) {
    return name.length < 1 ? 'Der Name fehlt.' : 'Der Name ist zu lang.';
  }
  const purpose = input.purpose.trim();
  if (purpose.length < 1 || purpose.length > PROCESSOR_PURPOSE_MAX) {
    return purpose.length < 1 ? 'Der Zweck fehlt.' : 'Der Zweck ist zu lang.';
  }
  if (!isCalendarDate(input.contractedOn) || input.contractedOn < '1900-01-01') {
    return 'Das Vertragsdatum ist ungültig.';
  }
  if (input.notes.trim().length > PROCESSOR_NOTES_MAX) return 'Die Notiz ist zu lang.';
  return null;
}
