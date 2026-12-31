export const PATIENT_TABS = [
  { key: 'uebersicht', label: 'Übersicht' },
  { key: 'termine', label: 'Termine' },
  { key: 'sitzungen', label: 'Sitzungen' },
  { key: 'rechnungen', label: 'Rechnungen' },
  { key: 'anamnesen', label: 'Anamnesen' },
  { key: 'therapieplaene', label: 'Therapiepläne' },
  { key: 'rezepte', label: 'Rezepte' },
  { key: 'dokumente', label: 'Dokumente' },
  { key: 'einwilligungen', label: 'Einwilligungen und Patientenportal' },
  { key: 'aenderungen', label: 'Änderungen und Aktenzugriff' },
] as const;

export type PatientTab = (typeof PATIENT_TABS)[number]['key'];

export function tabOf(value: string | null, hash: string): PatientTab {
  if (hash === '#sitzungen') return 'sitzungen';
  // Bisherige Links mit `?tab=stammdaten` öffnen weiter die Übersicht.
  if (value === 'stammdaten') return 'uebersicht';
  return PATIENT_TABS.find((item) => item.key === value)?.key ?? 'uebersicht';
}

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
  // Breite Tabs teilen sich den übrigen Platz auf beide Seiten.
  margin = Math.max(0, Math.min(margin, (bar.clientWidth - tab.width) / 2));
  let next = bar.scrollLeft;
  if (tab.width > bar.clientWidth || tab.left - margin < next) {
    next = tab.left - margin;
  } else if (tab.left + tab.width + margin > next + bar.clientWidth) {
    next = tab.left + tab.width + margin - bar.clientWidth;
  }
  return Math.min(max, Math.max(0, next));
}

/** Breite des Verlaufs an beiden Rändern. Der aktive Tab wird nicht ausgeblendet. */
export function tabFades(
  bar: { scrollLeft: number; clientWidth: number },
  tab: { left: number; width: number },
  size = 24,
): { before: number; after: number } {
  const clamp = (value: number) => Math.round(Math.min(size, Math.max(0, value)));
  const before = tab.left - bar.scrollLeft;
  const after = bar.scrollLeft + bar.clientWidth - (tab.left + tab.width);
  return {
    before: before + tab.width <= 0 ? size : clamp(before),
    after: after + tab.width <= 0 ? size : clamp(after),
  };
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

/** Rückt die Leiste so, dass am rechten Rand kein Tab halb sichtbar bleibt. */
export function tabAlignWhole(
  bar: { scrollLeft: number; clientWidth: number; scrollWidth: number },
  tabs: ReadonlyArray<{ left: number; width: number }>,
): number {
  const max = Math.max(0, bar.scrollWidth - bar.clientWidth);
  const right = bar.scrollLeft + bar.clientWidth;
  const partial = tabs.find((tab) => tab.left < right - 1 && tab.left + tab.width > right + 1);
  if (!partial) return bar.scrollLeft;
  const showFully = partial.left + partial.width - bar.clientWidth;
  if (showFully >= bar.scrollLeft && showFully <= max) return showFully;
  return Math.min(max, Math.max(0, partial.left - bar.clientWidth));
}
