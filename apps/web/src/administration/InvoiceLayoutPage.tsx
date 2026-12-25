import { Trash2 } from 'lucide-react';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  DEFAULT_INVOICE_LAYOUT,
  INVOICE_PAGE_SIZES,
  defaultLayoutFor,
  fontFamilyOptions,
  fontStyleLabel,
  isInvoicePageSize,
  layoutError,
  type InvoiceLayout,
  type InvoiceLayoutView,
  type InvoicePageSize,
} from '@hp/shared';
import { toast } from 'sonner';
import { ApiError, api } from '../api';
import { DropZone } from '../components/drop-zone';
import { IconAction } from '../components/icon-action';
import { InvoiceLayoutPreview } from './InvoiceLayoutPreview';

const FIELDS: Array<{ key: Exclude<keyof InvoiceLayout, 'pageSize'>; label: string }> = [
  { key: 'addressXMm', label: 'Adressfeld, links' },
  { key: 'addressYMm', label: 'Adressfeld, oben' },
  { key: 'addressWidthMm', label: 'Adressfeld, Breite' },
  { key: 'addressHeightMm', label: 'Adressfeld, Höhe' },
  { key: 'metaXMm', label: 'Datenblock, links' },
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
  const [view, setView] = useState<InvoiceLayoutView | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [pageSize, setPageSize] = useState<InvoicePageSize>('a4');
  const [sheet, setSheet] = useState<'first' | 'follow'>('first');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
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
  }, []);

  const layout = useMemo(() => (draft ? parseDraft(draft, pageSize) : null), [draft, pageSize]);
  const problem = layout ? layoutError(layout) : 'Ein Maß ist keine Zahl.';
  const families = view ? fontFamilyOptions(view.fonts) : [];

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
      toast.success('Rechnungslayout gespeichert.');
    } catch (caught) {
      setError(
        caught instanceof ApiError ? caught.message : 'Das Layout konnte nicht gespeichert werden.',
      );
    } finally {
      setSaving(false);
    }
  }

  async function upload(slot: 'first' | 'follow', file: File) {
    setError(null);
    const body = new FormData();
    body.set('file', file);
    try {
      const saved = await api<InvoiceLayoutView>(`/api/admin/invoice-layout/letterhead/${slot}`, {
        method: 'POST',
        body,
      });
      setView(saved);
      toast.success('Briefbogen gespeichert.');
    } catch (caught) {
      setError(
        caught instanceof ApiError
          ? caught.message
          : 'Der Briefbogen konnte nicht gespeichert werden.',
      );
    }
  }

  async function remove(slot: 'first' | 'follow') {
    setError(null);
    try {
      const saved = await api<InvoiceLayoutView>(`/api/admin/invoice-layout/letterhead/${slot}`, {
        method: 'DELETE',
      });
      setView(saved);
      toast.success('Gezeichneter Briefbogen wiederhergestellt.');
    } catch (caught) {
      setError(
        caught instanceof ApiError
          ? caught.message
          : 'Der Briefbogen konnte nicht entfernt werden.',
      );
    }
  }

  async function uploadFonts(files: File[]) {
    setError(null);
    try {
      let saved: InvoiceLayoutView | null = null;
      for (const file of files) {
        const body = new FormData();
        body.set('file', file);
        saved = await api<InvoiceLayoutView>('/api/admin/invoice-layout/fonts', {
          method: 'POST',
          body,
        });
      }
      if (saved) setView(saved);
      toast.success(files.length === 1 ? 'Schrift gespeichert.' : 'Schriften gespeichert.');
    } catch (caught) {
      setError(
        caught instanceof ApiError
          ? caught.message
          : 'Die Schrift konnte nicht gespeichert werden.',
      );
    }
  }

  async function removeFont(fontId: number) {
    setError(null);
    try {
      const saved = await api<InvoiceLayoutView>(`/api/admin/invoice-layout/fonts/${fontId}`, {
        method: 'DELETE',
      });
      setView(saved);
      toast.success('Schrift entfernt.');
    } catch (caught) {
      setError(
        caught instanceof ApiError ? caught.message : 'Die Schrift konnte nicht entfernt werden.',
      );
    }
  }

  async function selectFont(fontId: number | null) {
    setError(null);
    try {
      const saved = await api<InvoiceLayoutView>('/api/admin/invoice-layout/font', {
        method: 'PUT',
        body: JSON.stringify({ fontId }),
      });
      setView(saved);
      toast.success('Schrift gespeichert.');
    } catch (caught) {
      setError(
        caught instanceof ApiError
          ? caught.message
          : 'Die Schrift konnte nicht gespeichert werden.',
      );
    }
  }

  return (
    <section className="page">
      <header className="page-head">
        <div>
          <h1>Rechnungslayout</h1>
          <p className="muted">
            Format, Briefbogen, Schriften und Maße in Millimetern. Die nächste Rechnung verwendet
            den gespeicherten Stand.
          </p>
        </div>
      </header>
      {error ? <p className="banner error">{error}</p> : null}
      {loading ? <p className="muted">Layout wird geladen …</p> : null}
      {!loading && draft && view ? (
        <div className="layout-admin">
          <div>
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
            <LetterheadSlot
              title="Briefbogen, erste Seite"
              present={view.letterheadFirst !== null}
              onFile={(file) => void upload('first', file)}
              onRemove={() => void remove('first')}
            />
            <LetterheadSlot
              title="Briefbogen, Folgeseiten"
              present={view.letterheadFollow !== null}
              hint="Ohne eigenen Bogen gilt der Bogen der ersten Seite."
              onFile={(file) => void upload('follow', file)}
              onRemove={() => void remove('follow')}
            />
            <div className="logo-settings">
              <p className="drop-zone-label">Schriften</p>
              <p className="muted">
                TrueType oder OpenType, höchstens 2 MB. Mehrere Schnitte derselben Familie gehören
                zusammen. Dieselbe Familie gilt für Briefe, Atteste, Einverständnisse und Rezepte.
              </p>
              <label>
                Schriftfamilie
                <select
                  value={view.fontId ?? ''}
                  onChange={(event) => {
                    const value = event.target.value;
                    void selectFont(value === '' ? null : Number(value));
                  }}
                >
                  <option value="">Standardschrift</option>
                  {families.map((family) => (
                    <option key={family.id} value={family.id}>
                      {family.label}
                    </option>
                  ))}
                </select>
              </label>
              {view.fonts.length > 0 ? (
                <ul className="font-list">
                  {view.fonts.map((font) => (
                    <li key={font.id}>
                      <span>
                        {font.family} · {fontStyleLabel(font.style)} · {font.label}
                      </span>
                      {font.inUse ? (
                        <span className="muted">verwendet</span>
                      ) : (
                        <IconAction
                          label={`${font.label} entfernen`}
                          onClick={() => void removeFont(font.id)}
                        >
                          <Trash2 aria-hidden className="size-4" />
                        </IconAction>
                      )}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="muted">Ohne Upload gilt die bisherige Standardschrift.</p>
              )}
              <DropZone
                label="Schriften hochladen"
                hint="TTF oder OTF hier ablegen oder auswählen. Höchstens 2 MB je Datei."
                accept=".ttf,.otf,font/ttf,font/otf,application/font-sfnt"
                multiple
                onFiles={(files) => void uploadFonts(files)}
              />
            </div>
            <form className="customer-form" onSubmit={onSubmit}>
              <div className="form-grid measures">
                {FIELDS.map((field) => (
                  <label key={field.key}>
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
    </section>
  );
}

function LetterheadSlot({
  title,
  present,
  hint,
  onFile,
  onRemove,
}: {
  title: string;
  present: boolean;
  hint?: string;
  onFile: (file: File) => void;
  onRemove: () => void;
}) {
  return (
    <div className="logo-settings">
      <p className="drop-zone-label">{title}</p>
      {present ? (
        <div className="logo-current">
          <span>Briefbogen liegt vor.</span>
          <IconAction label={`${title} entfernen`} onClick={onRemove}>
            <Trash2 aria-hidden className="size-4" />
          </IconAction>
        </div>
      ) : (
        <p className="muted">{hint ?? 'Ohne Upload gilt der Briefbogen aus den Praxisdaten.'}</p>
      )}
      <DropZone
        label={`${title} hochladen`}
        hint="PDF oder SVG hier ablegen oder auswählen. Höchstens 8 MB."
        accept=".pdf,.svg,application/pdf,image/svg+xml"
        onFile={onFile}
      />
    </div>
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
