import { useCallback, useEffect, useRef, useState } from 'react';
import type { ListSort, ListSortConfig } from '@hp/shared';
import { useSearchParams } from 'react-router';
import { isCompleteDate } from '../date-filter';
import {
  patchParams,
  readDate,
  readPage,
  readSort,
  sortPatch,
  type ListDefaults,
} from './list-state';

const UNSORTED: ListSortConfig<string> = { keys: [], fallback: { key: '', direction: 'asc' } };

/** Hält Filter, Sortierung und Seite in der Adresse, ohne neue Einträge im Verlauf. */
export function useListParams<K extends string>(
  config: ListSortConfig<K> = UNSORTED as ListSortConfig<K>,
  defaults?: ListDefaults,
) {
  const [params, setParams] = useSearchParams();
  // Mehrere Änderungen vor dem nächsten Rendern bauen aufeinander auf.
  const latest = useRef(params);
  const rendered = useRef(params);
  if (rendered.current !== params) {
    rendered.current = params;
    latest.current = params;
  }

  const update = useCallback(
    (patch: Record<string, string>) => {
      latest.current = patchParams(latest.current, patch, defaults);
      setParams(latest.current, { replace: true });
    },
    [defaults, setParams],
  );

  return {
    params,
    update,
    page: readPage(params),
    setPage: (page: number) => update({ page: String(page) }),
    sort: readSort(config, params),
    setSort: (sort: ListSort<K>) => update(sortPatch(config, sort)),
  };
}

/**
 * Lokaler Stand eines Eingabefelds, der der Adresse folgt.
 * Eigene Schreibvorgänge überschreiben die laufende Eingabe nicht.
 */
export function useParamInput(value: string, write: (next: string) => void, delay = 0) {
  const [input, setInput] = useState(value);
  const written = useRef<string[]>([]);
  const writer = useRef(write);
  writer.current = write;

  useEffect(() => {
    const index = written.current.indexOf(value);
    if (index >= 0) {
      written.current = written.current.slice(index + 1);
      return;
    }
    written.current = [];
    setInput(value);
  }, [value]);

  const commit = useCallback((next: string) => {
    written.current.push(next);
    writer.current(next);
  }, []);

  const pending = useRef(false);
  useEffect(() => {
    if (delay === 0 || !pending.current) return;
    const timer = window.setTimeout(() => {
      pending.current = false;
      if (input !== value) commit(input);
    }, delay);
    return () => window.clearTimeout(timer);
  }, [input, value, delay, commit]);

  return {
    input,
    change(next: string) {
      setInput(next);
      if (delay > 0) pending.current = true;
      else if (next !== value) commit(next);
    },
    /** Setzt nur die Anzeige zurück, wenn der Aufrufer die Adresse selbst ändert. */
    reset(next = '') {
      pending.current = false;
      written.current = next === value ? [] : [next];
      setInput(next);
    },
  };
}

/** Datumsfilter. Unvollständige Eingaben bleiben im Feld und erreichen die Adresse nicht. */
export function useDateParam(
  params: URLSearchParams,
  key: string,
  update: (patch: Record<string, string>) => void,
) {
  const value = readDate(params, key);
  const field = useParamInput(value, (next) => update({ [key]: next }));
  const [draft, setDraft] = useState<string | null>(null);
  return {
    value,
    input: draft ?? field.input,
    change(next: string) {
      if (!isCompleteDate(next)) {
        setDraft(next);
        return;
      }
      setDraft(null);
      field.change(next);
    },
    reset() {
      setDraft(null);
      field.reset();
    },
  };
}
