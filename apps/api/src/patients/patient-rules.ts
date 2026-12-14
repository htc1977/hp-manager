import { PATIENT_GENDERS } from '@hp/shared';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const EARLIEST_BIRTH_DATE = '1900-01-01';

export type PatientDraft = {
  name: string;
  salutation: string;
  street: string;
  houseNumber: string;
  postalCode: string;
  city: string;
  email: string;
  phone: string;
  birthDate: string;
  gender: string;
  notes: string;
};

/** Erster Verstoß oder null. `today` ist ein ISO-Datum in Europe/Berlin. */
export function patientFieldError(draft: PatientDraft, today: string): string | null {
  return (
    lengthError(draft.name, 1, 200, 'Der Name fehlt.', 'Der Name ist zu lang.') ??
    lengthError(draft.salutation, 0, 40, '', 'Die Anrede ist zu lang.') ??
    lengthError(draft.street, 1, 200, 'Die Straße fehlt.', 'Die Straße ist zu lang.') ??
    lengthError(draft.houseNumber, 1, 20, 'Die Hausnummer fehlt.', 'Die Hausnummer ist zu lang.') ??
    lengthError(draft.postalCode, 1, 20, 'Die PLZ fehlt.', 'Die PLZ ist zu lang.') ??
    lengthError(draft.city, 1, 120, 'Der Ort fehlt.', 'Der Ort ist zu lang.') ??
    emailError(draft.email) ??
    lengthError(draft.phone, 0, 60, '', 'Das Telefon ist zu lang.') ??
    birthDateError(draft.birthDate, today) ??
    genderError(draft.gender) ??
    lengthError(draft.notes, 0, 4000, '', 'Die Notizen sind zu lang.')
  );
}

export function todayInBerlin(now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Berlin',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

export function isCalendarDate(value: string): boolean {
  const match = DATE.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
  );
}

/** LIKE-Sonderzeichen, damit eine Suche nach „%“ nicht alle Zeilen trifft. */
export function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (char) => `\\${char}`);
}

export function formatDateOnly(value: Date): string {
  const year = value.getUTCFullYear();
  const month = String(value.getUTCMonth() + 1).padStart(2, '0');
  const day = String(value.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function parseDateOnly(value: string): Date {
  const match = DATE.exec(value);
  if (!match) throw new Error('Kein Kalenderdatum');
  return new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
}

function emailError(value: string): string | null {
  if (value.length === 0) return 'Die E-Mail-Adresse fehlt.';
  if (value.length > 255 || !EMAIL.test(value)) return 'Die E-Mail-Adresse ist ungültig.';
  return null;
}

function genderError(value: string): string | null {
  if (value.length === 0) return 'Das Geschlecht fehlt.';
  if (!PATIENT_GENDERS.some((item) => item.key === value)) return 'Das Geschlecht ist ungültig.';
  return null;
}

function birthDateError(value: string, today: string): string | null {
  if (value.length === 0) return 'Das Geburtsdatum fehlt.';
  if (!isCalendarDate(value) || value < EARLIEST_BIRTH_DATE) {
    return 'Das Geburtsdatum ist ungültig.';
  }
  if (value > today) return 'Das Geburtsdatum liegt in der Zukunft.';
  return null;
}

function lengthError(
  value: string,
  min: number,
  max: number,
  missing: string,
  tooLong: string,
): string | null {
  if (value.length < min) return missing;
  if (value.length > max) return tooLong;
  return null;
}
