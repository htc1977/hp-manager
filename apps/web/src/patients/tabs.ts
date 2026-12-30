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

/** Waagerechte Position, bei der der aktive Tab vollständig in der Leiste steht. */
export function tabScrollLeft(
  bar: { scrollLeft: number; clientWidth: number; scrollWidth: number },
  tab: { left: number; width: number },
  margin = 24,
): number {
  const max = Math.max(0, bar.scrollWidth - bar.clientWidth);
  let next = bar.scrollLeft;
  if (tab.width + 2 * margin > bar.clientWidth || tab.left - margin < next) {
    next = tab.left - margin;
  } else if (tab.left + tab.width + margin > next + bar.clientWidth) {
    next = tab.left + tab.width + margin - bar.clientWidth;
  }
  return Math.min(max, Math.max(0, next));
}

export function tabScrollEdges(bar: {
  scrollLeft: number;
  clientWidth: number;
  scrollWidth: number;
}): { before: boolean; after: boolean } {
  return {
    before: bar.scrollLeft > 1,
    after: bar.scrollLeft + bar.clientWidth < bar.scrollWidth - 1,
  };
}
