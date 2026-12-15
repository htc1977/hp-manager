import { patientGenderLabel, type PatientAuditChange } from '@hp/shared';

const fieldOrder = [
  'name',
  'salutation',
  'street',
  'houseNumber',
  'postalCode',
  'city',
  'email',
  'phone',
  'birthDate',
  'gender',
  'notes',
  'active',
] as const;

const fieldLabels: Record<(typeof fieldOrder)[number], string> = {
  name: 'Name',
  salutation: 'Anrede',
  street: 'Straße',
  houseNumber: 'Hausnummer',
  postalCode: 'PLZ',
  city: 'Ort',
  email: 'E-Mail',
  phone: 'Telefon',
  birthDate: 'Geburtsdatum',
  gender: 'Geschlecht',
  notes: 'Notizen',
  active: 'Aktiv',
};

export function formatGermanDate(iso: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!match) return iso;
  return `${match[3]}.${match[2]}.${match[1]}`;
}

export function formatGermanTimestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat('de-DE', {
    timeZone: 'Europe/Berlin',
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date);
}

export function auditLines(event: PatientAuditChange): string[] {
  if (event.kind === 'access') return ['Akte geöffnet'];
  if (event.kind === 'deletion_requested') {
    const until =
      typeof event.after?.purgeAfter === 'string' ? formatGermanDate(event.after.purgeAfter) : '';
    return [until ? `Löschung vorgemerkt bis ${until}` : 'Löschung vorgemerkt'];
  }
  if (event.kind === 'deletion_revoked')
    return ['Löschvormerkung aufgehoben. Der Patient bleibt inaktiv.'];
  if (!event.before && event.after) return ['Patient angelegt'];
  const present = new Set([...Object.keys(event.before ?? {}), ...Object.keys(event.after ?? {})]);
  const lines = fieldOrder
    .filter((key) => present.has(key))
    .map(
      (key) =>
        `${fieldLabels[key]}: ${showField(key, event.before?.[key])} → ${showField(key, event.after?.[key])}`,
    );
  return lines.length > 0 ? lines : ['Änderung'];
}

function showField(key: string, value: string | boolean | null | undefined): string {
  if (value === undefined || value === null || value === '') return '—';
  if (typeof value === 'boolean') return value ? 'ja' : 'nein';
  if (key === 'gender') return patientGenderLabel(value);
  if (key === 'birthDate') return formatGermanDate(value);
  return value;
}
