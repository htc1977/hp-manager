import type { DocumentTemplateAuditChange } from './documents';

export const MAIL_SUBJECT_MAX = 200;
export const MAIL_BODY_MAX = 5000;

export const MAIL_PLACEHOLDER_LABELS = {
  'praxis.name': 'Name der Praxis',
  'praxis.adresse': 'Anschrift der Praxis',
  'patient.name': 'Name des Patienten',
  'rechnung.nummer': 'Rechnungsnummer',
  'rechnung.datum': 'Rechnungsdatum',
  'rechnung.betrag': 'Betrag',
  'rechnung.faellig': 'Fälligkeitsdatum',
  'rechnung.titel': 'Titel der Rechnung',
  'storno.ursprungsnummer': 'Nummer der stornierten Rechnung',
  'storno.ursprungsdatum': 'Datum der stornierten Rechnung',
  'termin.titel': 'Titel des Termins',
  'termin.beginn': 'Beginn des Termins',
  'termin.ort': 'Ort des Termins (ohne Ort entfällt die Zeile)',
  'anamnese.name': 'Name des Anamnese-Bogens',
} as const;

export type MailPlaceholder = keyof typeof MAIL_PLACEHOLDER_LABELS;

export interface MailTemplateWrite {
  subject: string;
  body: string;
  /** Optionaler Text nach dem festen Baustein. */
  closing: string;
}

export interface MailTemplateDefinition {
  kind: string;
  label: string;
  placeholders: readonly MailPlaceholder[];
  /** Fester Baustein zwischen Text und Folgetext. Ohne ihn gibt es keinen Folgetext. */
  block: string | null;
  /** Was das Layout fest einsetzt. */
  fixed: string | null;
  defaults: MailTemplateWrite;
}

const GREETING = 'Guten Tag {{patient.name}},';
const IGNORE = 'Wenn Sie diese E-Mail nicht erwarten, ignorieren Sie sie.';
const DOWNLOAD_HINT = 'Für den Download senden wir einen Code an diese E-Mail-Adresse.';
const PRACTICE: MailPlaceholder[] = ['praxis.name', 'praxis.adresse'];
const PATIENT: MailPlaceholder[] = ['patient.name', ...PRACTICE];
const INVOICE: MailPlaceholder[] = [
  'patient.name',
  'rechnung.nummer',
  'rechnung.datum',
  'rechnung.betrag',
];
const FACTS = 'der Rechnungsübersicht';
const CODE = 'dem Code';
const BUTTON = 'der Schaltfläche';
const INVOICE_FIXED = 'Rechnungsübersicht, Schaltfläche und Link';
const CODE_FIXED = 'Code und Gültigkeit';
const LINK_FIXED = 'Schaltfläche und Link';

export const MAIL_TEMPLATES = [
  {
    kind: 'invoice',
    label: 'Rechnung',
    placeholders: [...INVOICE, 'rechnung.faellig', 'rechnung.titel', ...PRACTICE],
    block: FACTS,
    fixed: INVOICE_FIXED,
    defaults: {
      subject: 'Rechnung {{rechnung.nummer}}',
      body: `${GREETING}\n\nIhre Rechnung {{rechnung.nummer}} vom {{rechnung.datum}} über {{rechnung.betrag}} stellen wir über den sicheren Download bereit.`,
      closing: DOWNLOAD_HINT,
    },
  },
  {
    kind: 'invoice_cancellation',
    label: 'Stornorechnung',
    placeholders: [
      ...INVOICE,
      'rechnung.titel',
      'storno.ursprungsnummer',
      'storno.ursprungsdatum',
      ...PRACTICE,
    ],
    block: FACTS,
    fixed: INVOICE_FIXED,
    defaults: {
      subject: 'Stornorechnung {{rechnung.nummer}}',
      body: `${GREETING}\n\nIhre Stornorechnung {{rechnung.nummer}} vom {{rechnung.datum}} über {{rechnung.betrag}} stellen wir über den sicheren Download bereit.\n\nStorno zu Rechnung {{storno.ursprungsnummer}} vom {{storno.ursprungsdatum}}`,
      closing: DOWNLOAD_HINT,
    },
  },
  {
    kind: 'payment_reminder',
    label: 'Zahlungserinnerung',
    placeholders: [...INVOICE, 'rechnung.faellig', ...PRACTICE],
    block: FACTS,
    fixed: INVOICE_FIXED,
    defaults: {
      subject: 'Zahlungserinnerung zu Rechnung {{rechnung.nummer}}',
      body: `${GREETING}\n\nzu unserer Rechnung {{rechnung.nummer}} vom {{rechnung.datum}} über {{rechnung.betrag}} ist der Betrag noch offen.`,
      closing: 'Die Rechnung laden Sie hier herunter:',
    },
  },
  {
    kind: 'download_code',
    label: 'Code für den Rechnungsdownload',
    placeholders: PRACTICE,
    block: CODE,
    fixed: CODE_FIXED,
    defaults: {
      subject: 'Ihr Code für den Rechnungsdownload',
      body: 'Ihr Code für den Rechnungsdownload:',
      closing: '',
    },
  },
  {
    kind: 'appointment_reminder',
    label: 'Terminerinnerung',
    placeholders: ['patient.name', 'termin.titel', 'termin.beginn', 'termin.ort', ...PRACTICE],
    block: null,
    fixed: null,
    defaults: {
      subject: 'Terminerinnerung: {{termin.titel}}',
      body: `${GREETING}\n\nwir erinnern an Ihren Termin „{{termin.titel}}“ am {{termin.beginn}}.\n\nOrt: {{termin.ort}}`,
      closing: '',
    },
  },
  {
    kind: 'anamnesis_invite',
    label: 'Anamnese-Zuweisung',
    placeholders: ['patient.name', 'anamnese.name', ...PRACTICE],
    block: BUTTON,
    fixed: LINK_FIXED,
    defaults: {
      subject: 'Ihr Anamnese-Bogen',
      body: `${GREETING}\n\ndie Praxis hat Ihnen den Anamnese-Bogen „{{anamnese.name}}“ zugewiesen. Über diesen Link melden Sie sich einmalig im Patientenportal an und füllen den Bogen aus. Der Link gilt sieben Tage und nur einmal. Später öffnen Sie den Bogen über die Anmeldung mit Ihrer E-Mail-Adresse, sobald der Zugang eingerichtet ist.`,
      closing: IGNORE,
    },
  },
  {
    kind: 'portal_invite',
    label: 'Portal-Einladung',
    placeholders: PATIENT,
    block: BUTTON,
    fixed: LINK_FIXED,
    defaults: {
      subject: 'Zugang zum Patientenportal',
      body: `${GREETING}\n\ndie Praxis lädt Sie ins Patientenportal ein. Über diesen Link bestätigen Sie Ihre E-Mail-Adresse. Der Link gilt sieben Tage und nur einmal.`,
      closing: `Danach melden Sie sich mit einem Code an, den wir an diese Adresse senden.\n\n${IGNORE}`,
    },
  },
  {
    kind: 'portal_code',
    label: 'Portal-Anmeldecode',
    placeholders: PRACTICE,
    block: CODE,
    fixed: CODE_FIXED,
    defaults: {
      subject: 'Ihr Anmeldecode für das Patientenportal',
      body: 'Ihr Code für die Anmeldung im Patientenportal:',
      closing: IGNORE,
    },
  },
  {
    kind: 'staff_code',
    label: 'Mitarbeiter-Anmeldecode',
    placeholders: PRACTICE,
    block: CODE,
    fixed: CODE_FIXED,
    defaults: {
      subject: 'Ihr Code für die Mitarbeiter-Anmeldung',
      body: 'Ihr Code für die Mitarbeiter-Anmeldung:',
      closing: IGNORE,
    },
  },
  {
    kind: 'password_reset',
    label: 'Passwort zurücksetzen',
    placeholders: PRACTICE,
    block: BUTTON,
    fixed: LINK_FIXED,
    defaults: {
      subject: 'Passwort zurücksetzen',
      body: 'Guten Tag,\n\nfür Ihr Konto wurde ein neues Passwort angefordert. Der Link gilt 15 Minuten und nur einmal.',
      closing: 'Wenn Sie das nicht waren, ignorieren Sie diese E-Mail.',
    },
  },
  {
    kind: 'smtp_test',
    label: 'SMTP-Testmail',
    placeholders: PRACTICE,
    block: null,
    fixed: null,
    defaults: {
      subject: 'SMTP-Test der Praxisverwaltung',
      body: 'Diese Testmail bestätigt, dass der SMTP-Versand eingerichtet ist.',
      closing: '',
    },
  },
] as const satisfies readonly MailTemplateDefinition[];

export type MailTemplateKind = (typeof MAIL_TEMPLATES)[number]['kind'];

export function mailTemplateDefinition(kind: string): MailTemplateDefinition | null {
  return MAIL_TEMPLATES.find((item) => item.kind === kind) ?? null;
}

export function isMailTemplateKind(kind: string): kind is MailTemplateKind {
  return mailTemplateDefinition(kind) !== null;
}

export const MAIL_PLACEHOLDER_PATTERN = /\{\{([^{}]*)\}\}/g;

function normalizeText(value: string): string {
  return value.replace(/\r\n?/g, '\n').trim();
}

export function normalizeMailTemplate(input: MailTemplateWrite): MailTemplateWrite {
  return {
    subject: normalizeText(input.subject),
    body: normalizeText(input.body),
    closing: normalizeText(input.closing),
  };
}

export function sameMailTemplate(left: MailTemplateWrite, right: MailTemplateWrite): boolean {
  const a = normalizeMailTemplate(left);
  const b = normalizeMailTemplate(right);
  return a.subject === b.subject && a.body === b.body && a.closing === b.closing;
}

export function mailPlaceholderError(
  definition: MailTemplateDefinition,
  text: string,
): string | null {
  const unknown = new Set<string>();
  for (const match of text.matchAll(MAIL_PLACEHOLDER_PATTERN)) {
    const key = (match[1] ?? '').trim();
    if (key === 'code' || key === 'link') {
      return `{{${key}}} ist kein Platzhalter. Code, Link und Schaltfläche setzt das Layout automatisch ein.`;
    }
    if (!(definition.placeholders as readonly string[]).includes(key)) unknown.add(match[0]);
  }
  if (unknown.size > 0) {
    const list = [...unknown].join(', ');
    return unknown.size === 1
      ? `Unbekannter Platzhalter: ${list}`
      : `Unbekannte Platzhalter: ${list}`;
  }
  const rest = text.replace(MAIL_PLACEHOLDER_PATTERN, '');
  if (rest.includes('{{') || rest.includes('}}')) {
    return 'Ein Platzhalter ist unvollständig. Er steht in der Form {{name}}.';
  }
  return null;
}

export type MailTemplateErrors = Partial<Record<keyof MailTemplateWrite, string>>;

export function mailTemplateErrors(
  definition: MailTemplateDefinition,
  input: MailTemplateWrite,
): MailTemplateErrors {
  const value = normalizeMailTemplate(input);
  const errors: MailTemplateErrors = {};
  const subject = /[\r\n]/.test(value.subject)
    ? 'Der Betreff muss in einer Zeile stehen.'
    : textError(definition, value.subject, 'Der Betreff', MAIL_SUBJECT_MAX, true);
  const body = textError(definition, value.body, 'Der Text', MAIL_BODY_MAX, true);
  const closing =
    !definition.block && value.closing
      ? 'Diese Mail hat keinen weiteren Text.'
      : textError(definition, value.closing, 'Der Text', MAIL_BODY_MAX, false);
  if (subject) errors.subject = subject;
  if (body) errors.body = body;
  if (closing) errors.closing = closing;
  return errors;
}

export function mailTemplateError(
  definition: MailTemplateDefinition,
  input: MailTemplateWrite,
): string | null {
  const errors = mailTemplateErrors(definition, input);
  return errors.subject ?? errors.body ?? errors.closing ?? null;
}

function textError(
  definition: MailTemplateDefinition,
  text: string,
  name: string,
  max: number,
  required: boolean,
): string | null {
  if (!text) return required ? `${name} fehlt.` : null;
  if (text.length > max) return `${name} hat höchstens ${max} Zeichen.`;
  return mailPlaceholderError(definition, text);
}

export interface MailTemplateListItem {
  kind: MailTemplateKind;
  label: string;
  subject: string;
  customized: boolean;
}

export interface MailTemplateDetail {
  kind: MailTemplateKind;
  customized: boolean;
  content: MailTemplateWrite;
  audit: DocumentTemplateAuditChange[];
}

export interface MailTemplatePreview {
  subject: string;
  text: string;
  html: string;
}
