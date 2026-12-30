export type SortDirection = 'asc' | 'desc';

export interface ListSort<K extends string> {
  key: K;
  direction: SortDirection;
}

export interface ListSortConfig<K extends string> {
  keys: readonly K[];
  fallback: ListSort<K>;
}

export const PATIENT_SORT = {
  keys: ['name', 'email', 'city', 'birthDate'],
  fallback: { key: 'name', direction: 'asc' },
} as const satisfies ListSortConfig<string>;

export const SESSION_SORT = {
  keys: ['date', 'patient'],
  fallback: { key: 'date', direction: 'desc' },
} as const satisfies ListSortConfig<string>;

export const INVOICE_SORT = {
  keys: ['number', 'date', 'amount'],
  fallback: { key: 'date', direction: 'desc' },
} as const satisfies ListSortConfig<string>;

export type PatientSortKey = (typeof PATIENT_SORT.keys)[number];
export type SessionSortKey = (typeof SESSION_SORT.keys)[number];
export type InvoiceSortKey = (typeof INVOICE_SORT.keys)[number];

/** Liest `sort` und `dir`. Fehlende Werte folgen der Voreinstellung, unbekannte ergeben null. */
export function parseListSort<K extends string>(
  config: ListSortConfig<K>,
  sort: string | null | undefined,
  dir: string | null | undefined,
): ListSort<K> | null {
  const key = sort ? config.keys.find((entry) => entry === sort) : config.fallback.key;
  const direction = dir || config.fallback.direction;
  if (key === undefined || (direction !== 'asc' && direction !== 'desc')) return null;
  return { key, direction };
}

const collator = new Intl.Collator('de', { numeric: true, sensitivity: 'base' });

/** Natürliche Reihenfolge: „RE-2026-9“ steht vor „RE-2026-10“. */
export function compareInvoiceNumbers(left: string, right: string): number {
  return collator.compare(left, right) || (left < right ? -1 : left > right ? 1 : 0);
}
