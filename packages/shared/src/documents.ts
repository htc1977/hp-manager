export const DOCUMENT_TEMPLATE_KINDS = [
  { key: 'letter', label: 'Brief' },
  { key: 'certificate', label: 'Attest' },
  { key: 'consent', label: 'Einverständnis' },
  { key: 'prescription', label: 'Rezept' },
] as const;

export type DocumentTemplateKind = (typeof DOCUMENT_TEMPLATE_KINDS)[number]['key'];

export const DOCUMENT_TEMPLATE_KIND_KEYS: readonly DocumentTemplateKind[] =
  DOCUMENT_TEMPLATE_KINDS.map((item) => item.key);

export const DOCUMENT_TEMPLATE_NAME_MAX = 200;
export const DOCUMENT_TEMPLATE_BODY_MAX = 20_000;

export const DOCUMENT_TEMPLATE_PLACEHOLDERS = [
  '{{patient.name}}',
  '{{patient.salutation}}',
  '{{patient.address}}',
  '{{patient.birthDate}}',
  '{{patient.email}}',
  '{{patient.phone}}',
  '{{practice.name}}',
  '{{practice.address}}',
  '{{date}}',
  '{{text}}',
] as const;

export type DocumentOrigin = 'upload' | 'generated';

export function isDocumentTemplateKind(value: string): value is DocumentTemplateKind {
  return DOCUMENT_TEMPLATE_KIND_KEYS.some((key) => key === value);
}

export function documentTemplateKindLabel(key: string): string {
  return DOCUMENT_TEMPLATE_KINDS.find((item) => item.key === key)?.label ?? key;
}

/** True, wenn der Vorlagentext den Zusatztext `{{text}}` erwartet. */
export function templateUsesExtraText(body: string): boolean {
  return /\{\{\s*text\s*\}\}/.test(body);
}

export interface DocumentTemplateListItem {
  id: number;
  kind: DocumentTemplateKind;
  name: string;
  active: boolean;
}

export interface DocumentTemplateRecord {
  id: number;
  kind: DocumentTemplateKind;
  name: string;
  body: string;
  active: boolean;
}

export type DocumentTemplateAuditValue = string | boolean | null;

export interface DocumentTemplateAuditChange {
  id: number;
  actor: string;
  at: string;
  before: Record<string, DocumentTemplateAuditValue> | null;
  after: Record<string, DocumentTemplateAuditValue> | null;
}

export interface DocumentTemplateDetail extends DocumentTemplateRecord {
  audit: DocumentTemplateAuditChange[];
}

export interface DocumentTemplateWrite {
  name: string;
  body: string;
}

export interface DocumentTemplateCreate extends DocumentTemplateWrite {
  kind: DocumentTemplateKind;
}

/** Aktive Vorlage für die Auswahl am Patienten. Der Text ist der aktuelle Stand. */
export interface DocumentTemplateOption {
  id: number;
  kind: DocumentTemplateKind;
  name: string;
  body: string;
}

export interface DocumentFromTemplate {
  templateId: number;
  title: string;
  text: string;
}

export interface PrescriptionCreate {
  templateId: number | null;
  title: string;
  text: string;
}
