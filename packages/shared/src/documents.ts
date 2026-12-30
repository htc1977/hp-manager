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
  '{{patient.anrede}}',
  '{{patient.adresse}}',
  '{{patient.geburtsdatum}}',
  '{{patient.email}}',
  '{{patient.telefon}}',
  '{{praxis.name}}',
  '{{praxis.adresse}}',
  '{{datum}}',
  '{{text}}',
] as const;

export type DocumentTemplatePlaceholder = (typeof DOCUMENT_TEMPLATE_PLACEHOLDERS)[number];

export const DOCUMENT_TEMPLATE_PLACEHOLDER_LABELS: Record<DocumentTemplatePlaceholder, string> = {
  '{{patient.name}}': 'Name des Patienten',
  '{{patient.anrede}}': 'Anrede des Patienten',
  '{{patient.adresse}}': 'Anschrift des Patienten',
  '{{patient.geburtsdatum}}': 'Geburtsdatum des Patienten',
  '{{patient.email}}': 'E-Mail des Patienten',
  '{{patient.telefon}}': 'Telefon des Patienten',
  '{{praxis.name}}': 'Name der Praxis',
  '{{praxis.adresse}}': 'Anschrift der Praxis',
  '{{datum}}': 'Heutiges Datum',
  '{{text}}': 'Zusatztext',
};

const PLACEHOLDER_RENAMES: Array<[string, string]> = [
  ['patient.salutation', 'patient.anrede'],
  ['patient.address', 'patient.adresse'],
  ['patient.birthDate', 'patient.geburtsdatum'],
  ['patient.phone', 'patient.telefon'],
  ['practice.name', 'praxis.name'],
  ['practice.address', 'praxis.adresse'],
  ['date', 'datum'],
];

/** Schreibt englische Platzhalter auf die deutschen Namen um. Leerzeichen in den Klammern bleiben erlaubt. */
export function rewriteTemplatePlaceholders(body: string): string {
  return body.replace(/\{\{\s*([a-zA-Z0-9_.]+)\s*\}\}/g, (match, key: string) => {
    const renamed = PLACEHOLDER_RENAMES.find(([from]) => from === key)?.[1];
    return renamed ? `{{${renamed}}}` : match;
  });
}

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
  /** Immer Markdown. Reiner Text aus früheren Fassungen kommt maskiert. */
  body: string;
  /** False, solange der gespeicherte Text reiner Text ist. */
  bodyMarkdown: boolean;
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

/** Ersetzter Text vor dem Erzeugen. */
export interface DocumentTextPreview {
  body: string;
  markdown: boolean;
}

export interface PrescriptionCreate {
  templateId: number | null;
  title: string;
  text: string;
}
