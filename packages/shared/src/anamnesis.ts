export const ANAMNESIS_NAME_MAX = 200;
export const ANAMNESIS_LABEL_MAX = 200;
export const ANAMNESIS_OPTION_MAX = 200;
export const ANAMNESIS_FIELDS_MAX = 40;
export const ANAMNESIS_OPTIONS_MIN = 2;
export const ANAMNESIS_OPTIONS_MAX = 20;
export const ANAMNESIS_TEXT_MAX = 10_000;
export const ANAMNESIS_DATE_MIN = '1900-01-01';
export const ANAMNESIS_DATE_MAX = '2100-12-31';

export const ANAMNESIS_FIELD_TYPES = [
  { key: 'text', label: 'Text' },
  { key: 'select', label: 'Auswahl' },
  { key: 'date', label: 'Datum' },
  { key: 'multiselect', label: 'Mehrfachauswahl' },
] as const;

export type AnamnesisFieldType = (typeof ANAMNESIS_FIELD_TYPES)[number]['key'];

export function anamnesisFieldTypeLabel(key: string): string {
  return ANAMNESIS_FIELD_TYPES.find((item) => item.key === key)?.label ?? key;
}

export function isAnamnesisFieldType(value: string): value is AnamnesisFieldType {
  return ANAMNESIS_FIELD_TYPES.some((item) => item.key === value);
}

/** Feld einer Vorlage oder der gespeicherte Stand auf einer Anamnese. */
export interface AnamnesisField {
  key: string;
  label: string;
  type: AnamnesisFieldType;
  required: boolean;
  /** Leer bei Text und Datum. */
  options: string[];
}

/** Text, Auswahl und Datum sind eine Zeichenkette. Mehrfachauswahl ist eine Liste. */
export type AnamnesisAnswer = string | string[];

export type AnamnesisAnswers = Record<string, AnamnesisAnswer>;

export interface AnamnesisTemplateWrite {
  name: string;
  fields: AnamnesisField[];
}

export interface AnamnesisTemplateListItem {
  id: number;
  name: string;
  active: boolean;
  fieldCount: number;
}

export interface AnamnesisTemplateRecord {
  id: number;
  name: string;
  active: boolean;
  fields: AnamnesisField[];
}

export type AnamnesisAuditValue = string | boolean | null;

export interface AnamnesisAuditChange {
  id: number;
  actor: string;
  at: string;
  before: Record<string, AnamnesisAuditValue> | null;
  after: Record<string, AnamnesisAuditValue> | null;
}

export interface AnamnesisTemplateDetail extends AnamnesisTemplateRecord {
  audit: AnamnesisAuditChange[];
}

/** Aktive Vorlage für das Ausfüllen. Felder sind der aktuelle Stand. */
export interface AnamnesisTemplateOption {
  id: number;
  name: string;
  fields: AnamnesisField[];
}

export interface AnamnesisWrite {
  date: string;
  answers: AnamnesisAnswers;
}

export interface AnamnesisCreate extends AnamnesisWrite {
  templateId: number;
}

export interface AnamnesisRecord {
  id: number;
  patientId: number;
  patientName: string;
  templateId: number;
  templateName: string;
  /** ISO-Datum JJJJ-MM-TT. */
  date: string;
  fields: AnamnesisField[];
  answers: AnamnesisAnswers;
  /** Vom Patienten im Portal auszufüllen. */
  portal: boolean;
}

export const ANAMNESIS_FILL_STATUSES = [
  { key: 'practice', label: 'in der Praxis ausgefüllt' },
  { key: 'open', label: 'offen' },
  { key: 'started', label: 'begonnen' },
  { key: 'completed', label: 'beendet' },
] as const;

export type AnamnesisFillStatus = (typeof ANAMNESIS_FILL_STATUSES)[number]['key'];

export function anamnesisFillStatusLabel(key: string, completedOn?: string | null): string {
  if (key === 'completed' && completedOn) return `beendet am ${completedOn}`;
  return ANAMNESIS_FILL_STATUSES.find((item) => item.key === key)?.label ?? key;
}

export interface AnamnesisListItem {
  id: number;
  patientId: number;
  patientName: string;
  templateName: string;
  date: string;
  excerpt: string;
  portal: boolean;
  fillStatus: AnamnesisFillStatus;
  /** ISO-Zeitpunkt der letzten abgeschlossenen Version. */
  completedAt: string | null;
  /** ISO-Zeitpunkt einer späteren Änderung nach dem ersten Abschluss. */
  changedAt: string | null;
  /** ISO-Zeitpunkt, bis zu dem der Portal-Link gilt. */
  linkExpiresAt: string | null;
}

/** Abgeschlossener Stand einer Portal-Anamnese. */
export interface AnamnesisVersion {
  id: number;
  /** ISO-Zeitpunkt. */
  at: string;
  answers: AnamnesisAnswers;
}

/** Stand des Portal-Links eines Patienten. Der Link selbst ist nicht abrufbar. */
export interface AnamnesisLink {
  state: 'valid' | 'used' | 'expired' | 'none';
  /** ISO-Zeitpunkt: Ablauf, bei `used` das Einlösen. */
  at: string | null;
  /** Gültige E-Mail-Adresse des Patienten, sonst null. */
  recipient: string | null;
  /** False, solange der Patient zur Löschung vorgemerkt ist. */
  resendable: boolean;
}

export interface AnamnesisResend {
  /** In der Rückfrage bestätigte Empfängeradresse. */
  recipient: string;
}

export interface AnamnesisDetail extends AnamnesisRecord {
  audit: AnamnesisAuditChange[];
  /** Neueste zuerst. */
  versions: AnamnesisVersion[];
  fillStatus: AnamnesisFillStatus;
  /** ISO-Zeitpunkt einer späteren Änderung nach dem ersten Abschluss. */
  changedAt: string | null;
  /** True, solange der Patient den abgeschlossenen Bogen nicht wieder geöffnet hat. */
  portalLocked: boolean;
  /** Nur bei einem zugewiesenen Bogen. */
  link: AnamnesisLink | null;
}

export interface AnamnesisAnswerChange {
  key: string;
  label: string;
  before: string;
  after: string;
  changed: boolean;
}

/** Gegenüberstellung zweier Stände. Geänderte Antworten stehen an `changed`. */
export function compareAnamnesisAnswers(
  fields: AnamnesisField[],
  before: AnamnesisAnswers,
  after: AnamnesisAnswers,
): AnamnesisAnswerChange[] {
  return fields.map((field) => {
    const left = answerDisplay(field, before);
    const right = answerDisplay(field, after);
    return {
      key: field.key,
      label: field.label,
      before: left,
      after: right,
      changed: left !== right,
    };
  });
}

function answerDisplay(field: AnamnesisField, answers: AnamnesisAnswers): string {
  const value = answers[field.key];
  if (field.type === 'multiselect') return Array.isArray(value) ? value.join(' · ') : '';
  return typeof value === 'string' ? value : '';
}

/** Angemeldeter Patient. Getrennt von der Mitarbeiter-Sitzung. */
export interface PortalPrincipal {
  patientId: number;
  name: string;
}

export interface PortalAnamnesisItem {
  id: number;
  templateName: string;
  versionCount: number;
  /** ISO-Zeitpunkt der letzten Version, sonst null. */
  lastVersionAt: string | null;
  /** True nach dem Abschluss, bis „Angaben ändern“. */
  submitted: boolean;
}

export interface PortalAnamnesis {
  id: number;
  templateName: string;
  fields: AnamnesisField[];
  answers: AnamnesisAnswers;
  submitted: boolean;
  lastVersionAt: string | null;
}
