import { todayInBerlin, type PatientRecord, type PracticeRecord } from '@hp/shared';

const PLACEHOLDER = /\{\{\s*([a-zA-Z0-9_.]+)\s*\}\}/g;

export function previewTemplate(
  body: string,
  patient: PatientRecord,
  practice: PracticeRecord,
  extra: string,
): string {
  const values: Record<string, string> = {
    'patient.name': patient.name.trim(),
    'patient.anrede': patient.salutation.trim(),
    'patient.adresse': joinAddress(
      [patient.street, patient.houseNumber].filter((part) => part.trim().length > 0).join(' '),
      [patient.postalCode, patient.city].filter((part) => part.trim().length > 0).join(' '),
    ),
    'patient.geburtsdatum': dotted(patient.birthDate),
    'patient.email': patient.email.trim(),
    'patient.telefon': patient.phone.trim(),
    'praxis.name': practice.name.trim(),
    'praxis.adresse': joinAddress(
      practice.street,
      [practice.postalCode, practice.city].filter((part) => part.trim().length > 0).join(' '),
    ),
    datum: dotted(todayInBerlin()),
    text: extra.trim(),
    'patient.salutation': patient.salutation.trim(),
    'patient.address': joinAddress(
      [patient.street, patient.houseNumber].filter((part) => part.trim().length > 0).join(' '),
      [patient.postalCode, patient.city].filter((part) => part.trim().length > 0).join(' '),
    ),
    'patient.birthDate': dotted(patient.birthDate),
    'patient.phone': patient.phone.trim(),
    'practice.name': practice.name.trim(),
    'practice.address': joinAddress(
      practice.street,
      [practice.postalCode, practice.city].filter((part) => part.trim().length > 0).join(' '),
    ),
    date: dotted(todayInBerlin()),
  };
  const replaced = body.replace(PLACEHOLDER, (match, key: string) => values[key] ?? match);
  if (!/\{\{\s*text\s*\}\}/.test(body) && extra.trim()) {
    return `${replaced.replace(/\s+$/, '')}\n\n${extra.trim()}`;
  }
  return replaced;
}

export function practiceUnkept(practice: PracticeRecord | null): boolean {
  if (!practice) return true;
  const name = practice.name.trim();
  return name.length === 0 || name === 'Praxis' || !practice.street.trim() || !practice.city.trim();
}

function joinAddress(street: string, city: string): string {
  return [street.trim(), city.trim()].filter((part) => part.length > 0).join(', ');
}

function dotted(iso: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim());
  if (!match) return iso;
  return `${match[3]}.${match[2]}.${match[1]}`;
}
