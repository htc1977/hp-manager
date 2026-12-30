import { parseListSort, type ListSort, type ListSortConfig, type SortDirection } from '@hp/shared';

export type SortOption<K extends string> = {
  key: K;
  label: string;
  /** Richtung beim ersten Klick auf die Spalte. */
  first: SortDirection;
};

/** Stand einer Liste in der Adresse. Werte gleich der Voreinstellung entfallen. */
export type ListDefaults = Readonly<Record<string, string>>;

export function readPage(params: URLSearchParams): number {
  const raw = params.get('page') ?? '';
  return /^[1-9]\d{0,5}$/.test(raw) ? Number(raw) : 1;
}

export function readSort<K extends string>(
  config: ListSortConfig<K>,
  params: URLSearchParams,
): ListSort<K> {
  return parseListSort(config, params.get('sort'), params.get('dir')) ?? config.fallback;
}

export function readChoice<T extends string>(
  params: URLSearchParams,
  key: string,
  choices: readonly T[],
  fallback: T,
): T {
  const raw = params.get(key);
  return choices.find((choice) => choice === raw) ?? fallback;
}

export function readDate(params: URLSearchParams, key: string): string {
  const raw = params.get(key) ?? '';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw) || raw < '1900-01-01') return '';
  const date = new Date(`${raw}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(raw) ? raw : '';
}

export function readId(params: URLSearchParams, key: string): number | null {
  const raw = params.get(key) ?? '';
  return /^[1-9]\d{0,9}$/.test(raw) ? Number(raw) : null;
}

/** Übernimmt Änderungen. Jede Änderung außer dem Blättern selbst führt auf die erste Seite. */
export function patchParams(
  params: URLSearchParams,
  patch: Record<string, string>,
  defaults: ListDefaults = {},
): URLSearchParams {
  const next = new URLSearchParams(params);
  if (!('page' in patch)) next.delete('page');
  for (const [key, value] of Object.entries(patch)) {
    const fallback = key === 'page' ? '1' : (defaults[key] ?? '');
    if (value === fallback || value === '') next.delete(key);
    else next.set(key, value);
  }
  return next;
}

export function sortPatch<K extends string>(
  config: ListSortConfig<K>,
  sort: ListSort<K>,
): Record<string, string> {
  const isDefault =
    sort.key === config.fallback.key && sort.direction === config.fallback.direction;
  return isDefault ? { sort: '', dir: '' } : { sort: sort.key, dir: sort.direction };
}

export function nextSort<K extends string>(
  current: ListSort<K>,
  option: SortOption<K>,
): ListSort<K> {
  if (current.key !== option.key) return { key: option.key, direction: option.first };
  return { key: option.key, direction: current.direction === 'asc' ? 'desc' : 'asc' };
}

export function withSort<K extends string>(params: URLSearchParams, sort: ListSort<K>) {
  params.set('sort', sort.key);
  params.set('dir', sort.direction);
  return params;
}

/** Seite, auf die eine leere Antwort hinter dem Ende ausweicht. */
export function fallbackPage(result: {
  items: readonly unknown[];
  page: number;
  total: number;
  pageSize: number;
}): number | null {
  if (result.items.length > 0 || result.page <= 1) return null;
  return Math.max(1, Math.ceil(result.total / result.pageSize));
}

export function countLabel(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`;
}

type ClickTarget = { closest(selector: string): unknown };

/** Ein Klick öffnet die Zeile, außer auf Bedienelementen und in deren Zellen. */
export function opensRow(target: ClickTarget, selection: string): boolean {
  if (selection.length > 0) return false;
  return !target.closest(
    'a, button, input, select, textarea, label, [role="switch"], .row-control',
  );
}
