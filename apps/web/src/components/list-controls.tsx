import type { MouseEvent, ReactNode } from 'react';
import type { ListSort } from '@hp/shared';
import { ArrowDown, ArrowUp, ArrowUpDown } from 'lucide-react';
import { useNavigate } from 'react-router';
import { toast } from 'sonner';
import { nextSort, opensRow, type SortOption } from './list-state';
import { useOriginState } from './origin';

type SortProps<K extends string> = {
  sort: ListSort<K>;
  onSort: (sort: ListSort<K>) => void;
};

export function SortHeader<K extends string>({
  option,
  sort,
  onSort,
  className,
}: SortProps<K> & { option: SortOption<K>; className?: string }) {
  const active = sort.key === option.key;
  const Icon = !active ? ArrowUpDown : sort.direction === 'asc' ? ArrowUp : ArrowDown;
  return (
    <th
      className={className}
      aria-sort={active ? (sort.direction === 'asc' ? 'ascending' : 'descending') : undefined}
    >
      <button
        type="button"
        className={active ? 'sort-button is-active' : 'sort-button'}
        onClick={() => onSort(nextSort(sort, option))}
      >
        {option.label}
        <Icon aria-hidden className="size-4" />
      </button>
    </th>
  );
}

/** Ersatz für die Spaltenüberschriften in der Kartenansicht. */
export function CardSort<K extends string>({
  options,
  sort,
  onSort,
}: SortProps<K> & { options: readonly SortOption<K>[] }) {
  return (
    <label className="field card-sort">
      Sortierung
      <select
        name="sort"
        value={`${sort.key}:${sort.direction}`}
        onChange={(event) => {
          const [key, direction] = event.target.value.split(':');
          const option = options.find((entry) => entry.key === key);
          if (option) onSort({ key: option.key, direction: direction === 'desc' ? 'desc' : 'asc' });
        }}
      >
        {options.flatMap((option) =>
          (['asc', 'desc'] as const).map((direction) => (
            <option key={`${option.key}:${direction}`} value={`${option.key}:${direction}`}>
              {option.label}, {direction === 'asc' ? 'aufsteigend' : 'absteigend'}
            </option>
          )),
        )}
      </select>
    </label>
  );
}

/** Zeile, die ihren Eintrag öffnet. Der Link in der Hauptspalte bleibt der Weg für die Tastatur. */
export function LinkRow({
  className,
  children,
  ...target
}: ({ to: string } | { onOpen: () => void }) & {
  className?: string;
  children: ReactNode;
}) {
  const navigate = useNavigate();
  const state = useOriginState();
  function open(event: MouseEvent<HTMLTableRowElement>) {
    if (!(event.target instanceof Element)) return;
    if (!opensRow(event.target, window.getSelection()?.toString() ?? '')) return;
    if ('onOpen' in target) target.onOpen();
    else if (event.ctrlKey || event.metaKey) window.open(target.to, '_blank', 'noopener');
    else void navigate(target.to, { state });
  }
  return (
    <tr className={className ? `link-row ${className}` : 'link-row'} onClick={open}>
      {children}
    </tr>
  );
}

export function Pager({
  page,
  total,
  pageSize,
  onPage,
}: {
  page: number;
  total: number;
  pageSize: number;
  onPage: (page: number) => void;
}) {
  if (total <= pageSize) return null;
  const pages = Math.max(1, Math.ceil(total / pageSize));
  return (
    <nav className="pager" aria-label="Seiten">
      <button
        type="button"
        className="button ghost"
        disabled={page <= 1}
        onClick={() => onPage(Math.max(1, page - 1))}
      >
        Zurück
      </button>
      <p>
        Seite {page} von {pages}
      </p>
      <button
        type="button"
        className="button ghost"
        disabled={page >= pages}
        onClick={() => onPage(page + 1)}
      >
        Weiter
      </button>
    </nav>
  );
}

export function ListLoading({ children }: { children: ReactNode }) {
  return (
    <p className="muted list-loading" role="status">
      {children}
    </p>
  );
}

/** Bestätigt eine sofort gespeicherte Änderung und bietet an, sie zurückzunehmen. */
export function offerUndo(id: string, message: string, undo: () => Promise<void>) {
  toast.success(message, {
    id,
    duration: 8000,
    action: {
      label: 'Rückgängig',
      onClick: () => {
        void undo().then(
          () => toast.success('Änderung zurückgenommen.'),
          (caught: unknown) =>
            toast.error(
              caught instanceof Error && caught.message
                ? caught.message
                : 'Die Änderung wurde nicht zurückgenommen.',
            ),
        );
      },
    },
  });
}
