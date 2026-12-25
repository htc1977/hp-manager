/** Nur vollständige Kalendertage ab 1900 gehen an die Liste. */
export function isCompleteDate(value: string): boolean {
  return value === '' || (/^\d{4}-\d{2}-\d{2}$/.test(value) && value >= '1900-01-01');
}

/** Ein leeres Ende bleibt offen. Sonst muss Von vor oder auf Bis liegen. */
export function isOrderedRange(from: string, to: string): boolean {
  return from === '' || to === '' || from <= to;
}
