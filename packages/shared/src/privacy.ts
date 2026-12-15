export const CONSENT_SUBJECT_MAX = 200;
export const CONSENT_VERSION_MAX = 40;
export const PROCESSOR_NAME_MAX = 200;
export const PROCESSOR_PURPOSE_MAX = 500;
export const PROCESSOR_NOTES_MAX = 2_000;

export const DEFAULT_RETENTION_DAYS = 3650;
export const MIN_RETENTION_DAYS = 1;
export const MAX_RETENTION_DAYS = 36_500;
export const DEFAULT_WEEKLY_CAPACITY_MINUTES = 2_400;
export const MIN_WEEKLY_CAPACITY_MINUTES = 60;
export const MAX_WEEKLY_CAPACITY_MINUTES = 10_080;

export const CONSENT_DECISIONS = [
  { key: 'granted', label: 'erteilt' },
  { key: 'withdrawn', label: 'widerrufen' },
] as const;

export type ConsentDecision = (typeof CONSENT_DECISIONS)[number]['key'];

export function consentDecisionLabel(key: string): string {
  return CONSENT_DECISIONS.find((item) => item.key === key)?.label ?? key;
}

export interface ConsentRecord {
  id: number;
  patientId: number;
  subject: string;
  version: string;
  decision: ConsentDecision;
  recordedAt: string;
  actor: string;
}

export interface ConsentWrite {
  subject: string;
  version: string;
  decision: string;
}

export interface PrivacySettings {
  retentionDays: number;
  weeklyCapacityMinutes: number;
}

export interface DeletionProtocolItem {
  id: number;
  patientId: number;
  requestedAt: string;
  purgeAfter: string;
  purgedAt: string;
  actor: string;
  requestedBy: string;
  sessions: number;
  appointments: number;
  anamneses: number;
  therapyPlans: number;
  documents: number;
  invoices: number;
  consents: number;
}

export interface PurgeResult {
  purged: number;
}

export interface ProcessorRecord {
  id: number;
  name: string;
  purpose: string;
  contractedOn: string;
  notes: string;
}

export interface ProcessorWrite {
  name: string;
  purpose: string;
  contractedOn: string;
  notes: string;
}
