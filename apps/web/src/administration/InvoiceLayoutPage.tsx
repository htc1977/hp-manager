import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  DEFAULT_INVOICE_LAYOUT,
  INVOICE_PAGE_SIZES,
  defaultLayoutFor,
  isInvoicePageSize,
  layoutError,
  type InvoiceLayout,
  type InvoiceLayoutView,
  type InvoicePageSize,
} from '@hp/shared';
import { toast } from 'sonner';
import { ApiError, api } from '../api';
import { useUnsavedChanges } from '../components/unsaved-changes';
import { InvoiceLayoutPreview } from './InvoiceLayoutPreview';

const FIELDS: Array<{ key: Exclude<keyof InvoiceLayout, 'pageSize'>; label: string }> = [
  { key: 'addressXMm', label: 'Adressfeld, links' },
  { key: 'addressYMm', label: 'Adressfeld, oben' },
  { key: 'addressWidthMm', label: 'Adressfeld, Breite' },
  { key: 'addressHeightMm', label: 'Adressfeld, Höhe' },
  { key: 'metaRightMm', label: 'Datenblock, Abstand rechts' },
  { key: 'metaYMm', label: 'Datenblock, oben' },
  { key: 'contentTopFirstMm', label: 'Inhaltsbeginn, erste Seite' },
  { key: 'contentTopFollowMm', label: 'Inhaltsbeginn, Folgeseiten' },
  { key: 'bottomGapFirstMm', label: 'Abstand zum Seitenende, erste Seite' },
  { key: 'bottomGapFollowMm', label: 'Abstand zum Seitenende, Folgeseiten' },
  { key: 'pageNumberXMm', label: 'Seite x, links' },
  { key: 'pageNumberYMm', label: 'Seite x, oben' },
  { key: 'qrSizeMm', label: 'GiroCode, Kantenlänge' },
  { key: 'contentRightMm', label: 'Rechte Kante' },
  { key: 'rowPaddingMm', label: 'Innenabstand der Zeilen' },
];

type Draft = Record<Exclude<keyof InvoiceLayout, 'pageSize'>, string>;

export function InvoiceLayoutPage() {
  return <InvoiceLayoutEditor />;
}

export function InvoiceLayoutEditor({
  view: initialView,
  onSaved,
}: {
  view?: InvoiceLayoutView;
  onSaved?: (view: InvoiceLayoutView) => void;
} = {}) {
  const [view, setView] = useState<InvoiceLayoutView | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [pageSize, setPageSize] = useState<InvoicePageSize>('a4');
  const [sheet, setSheet] = useState<'first' | 'follow'>('first');
  const [loading, setLoading] = useState(!initialView);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const embedded = initialView != null;

  useEffect(() => {
    if (initialView) {
      setView(initialView);
      setPageSize(initialView.layout.pageSize);
      setDraft((current) =>
        current && pageSize === initialView.layout.pageSize ? current : toDraft(initialView.layout),
      );
      setLoading(false);
      return;
    }
    const controller = new AbortController();
    api<InvoiceLayoutView>('/api/admin/invoice-layout', { signal: controller.signal })
      .then((loaded) => {
        setView(loaded);
        setDraft(toDraft(loaded.layout));
        setPageSize(loaded.layout.pageSize);
      })
      .catch((caught: unknown) => {
        if (caught instanceof DOMException && caught.name === 'AbortError') return;
        setError(caught instanceof ApiError ? caught.message : 'Das Layout ist nicht erreichbar.');
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [initialView]);

  const layout = useMemo(() => (draft ? parseDraft(draft, pageSize) : null), [draft, pageSize]);
  const problem = layout ? layoutError(layout) : 'Ein Maß ist keine Zahl.';
  useUnsavedChanges(
    view !== null &&
      draft !== null &&
      (pageSize !== view.layout.pageSize ||
        JSON.stringify(draft) !== JSON.stringify(toDraft(view.layout))),
  );
  function apply(next: InvoiceLayoutView) {
    setView(next);
    setDraft(toDraft(next.layout));
    setPageSize(next.layout.pageSize);
  }

  function changePageSize(next: InvoicePageSize) {
    setPageSize(next);
    if (!layout) {
      setDraft(toDraft(defaultLayoutFor(next)));
      return;
    }
    const candidate = { ...layout, pageSize: next };
    if (layoutError(candidate)) setDraft(toDraft(defaultLayoutFor(next)));
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (!layout || problem) {
      setError(problem ?? 'Das Layout ist ungültig.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const saved = await api<InvoiceLayoutView>('/api/admin/invoice-layout', {
        method: 'PUT',
        body: JSON.stringify(layout),
      });
      apply(saved);
      onSaved?.(saved);
      toast.success('Rechnungslayout gespeichert.');
    } catch (caught) {
      setError(
        caught instanceof ApiError ? caught.message : 'Das Layout konnte nicht gespeichert werden.',
      );
    } finally {
      setSaving(false);
    }
  }

  const body = (
    <>
      {error ? <p className="banner error">{error}</p> : null}
      {loading ? <p className="muted">Layout wird geladen …</p> : null}
      {!loading && draft && view ? (
        <div className="layout-admin">
          <div>
            {embedded ? null : (
              <div className="logo-settings">
                <label>
                  Formatgröße
                  <select
                    value={pageSize}
                    onChange={(event) => {
                      const next = event.target.value;
                      if (isInvoicePageSize(next)) changePageSize(next);
                    }}
                  >
                    {INVOICE_PAGE_SIZES.map((entry) => (
                      <option key={entry.key} value={entry.key}>
                        {entry.label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            )}
            <form className="customer-form" onSubmit={onSubmit}>
              <div className="form-grid sized">
                {FIELDS.map((field) => (
                  <label key={field.key} className="field-short">
                    {field.label}
                    <input
                      inputMode="decimal"
                      value={draft[field.key]}
                      onChange={(event) => setDraft({ ...draft, [field.key]: event.target.value })}
                    />
                  </label>
                ))}
              </div>
              {problem ? <p className="banner error">{problem}</p> : null}
              <div className="form-actions">
                <button type="submit" className="button" disabled={saving || problem !== null}>
                  {saving ? 'Speichert …' : 'Speichern'}
                </button>
              </div>
            </form>
          </div>
          <div>
            <div className="segmented" role="group" aria-label="Seite">
              <button
                type="button"
                aria-pressed={sheet === 'first'}
                className={sheet === 'first' ? 'is-selected' : undefined}
                onClick={() => setSheet('first')}
              >
                Erste Seite
              </button>
              <button
                type="button"
                aria-pressed={sheet === 'follow'}
                className={sheet === 'follow' ? 'is-selected' : undefined}
                onClick={() => setSheet('follow')}
              >
                Folgeseite
              </button>
            </div>
            <InvoiceLayoutPreview view={view} layout={layout ?? view.layout} sheet={sheet} />
          </div>
        </div>
      ) : null}
    </>
  );

  if (embedded) return body;
  return (
    <section className="page">
      <header className="page-head">
        <div>
          <h1>Rechnungslayout</h1>
          <p className="muted">
            Format und Maße in Millimetern. Briefpapier und Schrift liegen unter Briefpapier. Die
            nächste Rechnung verwendet den gespeicherten Stand.
          </p>
        </div>
      </header>
      {body}
    </section>
  );
}

function toDraft(layout: InvoiceLayout): Draft {
  const draft = {} as Draft;
  for (const field of FIELDS) draft[field.key] = formatMm(layout[field.key]);
  return draft;
}

function parseDraft(draft: Draft, pageSize: InvoicePageSize): InvoiceLayout | null {
  const numbers = { ...DEFAULT_INVOICE_LAYOUT, pageSize };
  for (const field of FIELDS) {
    const parsed = Number(draft[field.key].trim().replace(',', '.'));
    if (!Number.isFinite(parsed)) return null;
    numbers[field.key] = parsed;
  }
  return numbers;
}

function formatMm(value: number): string {
  return value.toFixed(2).replace('.', ',');
}
