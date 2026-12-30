import {
  DOCUMENT_TEMPLATE_BODY_MAX,
  DOCUMENT_TEMPLATE_NAME_MAX,
  isDocumentTemplateKind,
  templateUsesExtraText,
} from '@hp/shared';

export function templateNameError(name: string): string | null {
  const value = name.trim();
  if (value.length === 0) return 'Der Name fehlt.';
  if (value.length > DOCUMENT_TEMPLATE_NAME_MAX) return 'Der Name ist zu lang.';
  return null;
}

export function templateBodyError(body: string): string | null {
  const value = normalizeTemplateText(body);
  if (value.length === 0) return 'Der Text fehlt.';
  if (value.length > DOCUMENT_TEMPLATE_BODY_MAX) return 'Der Text ist zu lang.';
  return null;
}

export function templateKindError(kind: string): string | null {
  if (!isDocumentTemplateKind(kind)) return 'Die Art ist ungültig.';
  return null;
}

/** Zusatztext beim Erzeugen. `required` gilt für ein Rezept ohne Vorlage. */
export function extraTextError(text: string, required: boolean): string | null {
  const value = text.trim();
  if (required && value.length === 0) return 'Der Text fehlt.';
  if (value.length > DOCUMENT_TEMPLATE_BODY_MAX) return 'Der Text ist zu lang.';
  return null;
}

export function normalizeTemplateText(value: string): string {
  return value.replace(/\r\n/g, '\n').trim();
}

export type TemplateFillInput = {
  patient: {
    name: string;
    salutation: string;
    street: string;
    houseNumber: string;
    postalCode: string;
    city: string;
    email: string;
    phone: string;
    /** ISO-Datum JJJJ-MM-TT. */
    birthDate: string;
  };
  practice: {
    name: string;
    street: string;
    postalCode: string;
    city: string;
  };
  /** Heutiger Tag in Europe/Berlin, JJJJ-MM-TT. */
  today: string;
  text: string;
};

export const PLACEHOLDER = /\{\{\s*([a-zA-Z0-9_.]+)\s*\}\}/g;

/** Ersetzt die Platzhalter. Unbekannte bleiben stehen. */
export function fillTemplate(body: string, input: TemplateFillInput): string {
  const template = normalizeTemplateText(body);
  const extra = input.text.trim();
  const values = placeholderValues(input, extra);
  const replaced = template.replace(PLACEHOLDER, (match, key: string) => {
    const value = values[key];
    return value === undefined ? match : value;
  });
  if (!templateUsesExtraText(template) && extra.length > 0) {
    return `${replaced.replace(/\s+$/, '')}\n\n${extra}`;
  }
  return replaced;
}

export function generatedFileName(title: string): string {
  const base = title
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Za-z0-9._-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 80);
  return `${base || 'dokument'}.pdf`;
}

export function placeholderValues(input: TemplateFillInput, extra: string): Record<string, string> {
  const patient = input.patient;
  const practice = input.practice;
  return {
    'patient.name': patient.name.trim(),
    'patient.anrede': patient.salutation.trim(),
    'patient.adresse': joinAddress(
      [patient.street, patient.houseNumber].filter((part) => part.trim().length > 0).join(' '),
      [patient.postalCode, patient.city].filter((part) => part.trim().length > 0).join(' '),
    ),
    'patient.geburtsdatum': dottedDate(patient.birthDate),
    'patient.email': patient.email.trim(),
    'patient.telefon': patient.phone.trim(),
    'praxis.name': practice.name.trim(),
    'praxis.adresse': joinAddress(
      practice.street,
      [practice.postalCode, practice.city].filter((part) => part.trim().length > 0).join(' '),
    ),
    datum: dottedDate(input.today),
    text: extra,
    'patient.salutation': patient.salutation.trim(),
    'patient.address': joinAddress(
      [patient.street, patient.houseNumber].filter((part) => part.trim().length > 0).join(' '),
      [patient.postalCode, patient.city].filter((part) => part.trim().length > 0).join(' '),
    ),
    'patient.birthDate': dottedDate(patient.birthDate),
    'patient.phone': patient.phone.trim(),
    'practice.name': practice.name.trim(),
    'practice.address': joinAddress(
      practice.street,
      [practice.postalCode, practice.city].filter((part) => part.trim().length > 0).join(' '),
    ),
    date: dottedDate(input.today),
  };
}

function joinAddress(street: string, city: string): string {
  return [street.trim(), city.trim()].filter((part) => part.length > 0).join(', ');
}

function dottedDate(iso: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim());
  if (!match) return iso.trim();
  return `${match[3]}.${match[2]}.${match[1]}`;
}
