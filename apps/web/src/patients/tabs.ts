export const PATIENT_TABS = [
  { key: 'stammdaten', label: 'Stammdaten und Kennzahlen' },
  { key: 'termine', label: 'Termine' },
  { key: 'sitzungen', label: 'Sitzungen' },
  { key: 'anamnesen', label: 'Anamnesen' },
  { key: 'therapieplaene', label: 'Therapiepläne' },
  { key: 'rezepte', label: 'Rezepte' },
  { key: 'dokumente', label: 'Dokumente' },
  { key: 'einwilligungen', label: 'Einwilligungen und Patientenportal' },
  { key: 'aenderungen', label: 'Änderungen und Aktenzugriff' },
] as const;

export type PatientTab = (typeof PATIENT_TABS)[number]['key'];

export function patientTabPath(id: number | string, tab: PatientTab): string {
  return `/patienten/${id}?tab=${tab}`;
}

/** Rezepte liegen in einem eigenen Tab der Patientenakte. */
export function documentTab(kind: string | null | undefined): PatientTab {
  return kind === 'prescription' ? 'rezepte' : 'dokumente';
}
