import { Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router';
import {
  DOCUMENT_PAGE_SIZES,
  DOCUMENT_TEMPLATE_KINDS,
  INVOICE_PAGE_SIZES,
  allowedDocumentPageSizes,
  defaultLayoutFor,
  documentLetterheadError,
  documentPageSizeLabel,
  fontFamilyOptions,
  fontStyleLabel,
  isInvoicePageSize,
  layoutError,
  type DocumentLetterheadKindView,
  type DocumentLetterheadView,
  type DocumentPageSize,
  type DocumentSpacing,
  type DocumentTemplateKind,
  type InvoiceLayoutView,
  type InvoicePageSize,
} from '@hp/shared';
import { toast } from 'sonner';
import { ApiError, api } from '../api';
import { useConfirmLeave, useUnsavedChanges } from '../components/unsaved-changes';
import { DropZone } from '../components/drop-zone';
import { IconAction } from '../components/icon-action';
import { DocumentLetterheadPreview } from './DocumentLetterheadPreview';
import { InvoiceLayoutEditor } from './InvoiceLayoutPage';

type KindTab = DocumentTemplateKind | 'invoice';

export function DocumentLetterheadPage() {
  const [params] = useSearchParams();
  const confirmLeave = useConfirmLeave();
  const [sizeDraft, setSizeDraft] = useState<InvoicePageSize | null>(null);
  const [fontDraft, setFontDraft] = useState<string | null>(null);
  const [view, setView] = useState<DocumentLetterheadView | null>(null);
  const [invoice, setInvoice] = useState<InvoiceLayoutView | null>(null);
  const requested = params.get('art');
  const [kind, setKind] = useState<KindTab>(
    requested === 'letter' ||
      requested === 'certificate' ||
      requested === 'consent' ||
      requested === 'prescription'
      ? requested
      : 'invoice',
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [sheet, setSheet] = useState<'first' | 'follow'>('first');

  useEffect(() => {
    const controller = new AbortController();
    Promise.all([
      api<DocumentLetterheadView>('/api/admin/document-letterheads', { signal: controller.signal }),
      api<InvoiceLayoutView>('/api/admin/invoice-layout', { signal: controller.signal }),
    ])
      .then(([documents, layout]) => {
        setView(documents);
        setInvoice(layout);
      })
      .catch((caught: unknown) => {
        if (caught instanceof DOMException && caught.name === 'AbortError') return;
        setError(
          caught instanceof ApiError ? caught.message : 'Das Briefpapier ist nicht erreichbar.',
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, []);

  const current = view?.kinds.find((entry) => entry.kind === kind) ?? null;
  const families = invoice ? fontFamilyOptions(invoice.fonts) : [];
  const storedFont = String(invoice?.fontId ?? '');
  const font =
    fontDraft !== null && (fontDraft === '' || families.some((f) => String(f.id) === fontDraft))
      ? fontDraft
      : storedFont;
  const size = sizeDraft ?? invoice?.layout.pageSize ?? 'a4';
  const sizeChanged = invoice !== null && size !== invoice.layout.pageSize;
  const fontChanged = font !== storedFont;
  useUnsavedChanges(sizeChanged || fontChanged);

  async function chooseKind(next: KindTab) {
    if (next === kind || !(await confirmLeave())) return;
    setSizeDraft(null);
    setFontDraft(null);
    setKind(next);
  }

  async function saveFormat(
    next: DocumentPageSize,
    customWidthMm: number | null,
    customHeightMm: number | null,
    spacing?: DocumentSpacing,
  ) {
    if (!current || kind === 'invoice') return;
    const layout = {
      kind: current.kind,
      pageSize: next,
      customWidthMm: next === 'custom' ? customWidthMm : null,
      customHeightMm: next === 'custom' ? customHeightMm : null,
      contentTopFirstMm: spacing?.contentTopFirstMm ?? current.contentTopFirstMm,
      contentTopFollowMm: spacing?.contentTopFollowMm ?? current.contentTopFollowMm,
      bottomGapFirstMm: spacing?.bottomGapFirstMm ?? current.bottomGapFirstMm,
      bottomGapFollowMm: spacing?.bottomGapFollowMm ?? current.bottomGapFollowMm,
      marginLeftMm: spacing?.marginLeftMm ?? current.marginLeftMm,
      marginRightMm: spacing?.marginRightMm ?? current.marginRightMm,
    };
    const problem = documentLetterheadError(layout);
    if (problem) {
      setError(problem);
      return;
    }
    setError(null);
    try {
      const saved = await api<DocumentLetterheadView>(`/api/admin/document-letterheads/${kind}`, {
        method: 'PUT',
        body: JSON.stringify({
          pageSize: layout.pageSize,
          customWidthMm: layout.customWidthMm,
          customHeightMm: layout.customHeightMm,
          contentTopFirstMm: layout.contentTopFirstMm,
          contentTopFollowMm: layout.contentTopFollowMm,
          bottomGapFirstMm: layout.bottomGapFirstMm,
          bottomGapFollowMm: layout.bottomGapFollowMm,
          marginLeftMm: layout.marginLeftMm,
          marginRightMm: layout.marginRightMm,
        }),
      });
      setView(saved);
      toast.success('Formatgröße gespeichert.');
    } catch (caught) {
      setError(
        caught instanceof ApiError
          ? caught.message
          : 'Die Formatgröße konnte nicht gespeichert werden.',
      );
    }
  }

  async function saveInvoiceSize(next: InvoicePageSize) {
    if (!invoice) return;
    setError(null);
    try {
      const candidate = { ...invoice.layout, pageSize: next };
      const saved = await api<InvoiceLayoutView>('/api/admin/invoice-layout', {
        method: 'PUT',
        body: JSON.stringify(layoutError(candidate) ? defaultLayoutFor(next) : candidate),
      });
      setInvoice(saved);
      setSizeDraft(null);
      toast.success('Formatgröße gespeichert.');
    } catch (caught) {
      setError(
        caught instanceof ApiError
          ? caught.message
          : 'Die Formatgröße konnte nicht gespeichert werden.',
      );
    }
  }

  async function upload(slot: 'first' | 'follow', file: File) {
    setError(null);
    const body = new FormData();
    body.set('file', file);
    try {
      if (kind === 'invoice') {
        const saved = await api<InvoiceLayoutView>(`/api/admin/invoice-layout/letterhead/${slot}`, {
          method: 'POST',
          body,
        });
        setInvoice(saved);
      } else {
        const saved = await api<DocumentLetterheadView>(
          `/api/admin/document-letterheads/${kind}/${slot}`,
          { method: 'POST', body },
        );
        setView(saved);
      }
      toast.success('Briefpapier gespeichert.');
    } catch (caught) {
      setError(
        caught instanceof ApiError
          ? caught.message
          : 'Das Briefpapier konnte nicht gespeichert werden.',
      );
    }
  }

  async function remove(slot: 'first' | 'follow') {
    setError(null);
    try {
      if (kind === 'invoice') {
        const saved = await api<InvoiceLayoutView>(`/api/admin/invoice-layout/letterhead/${slot}`, {
          method: 'DELETE',
        });
        setInvoice(saved);
      } else {
        const saved = await api<DocumentLetterheadView>(
          `/api/admin/document-letterheads/${kind}/${slot}`,
          { method: 'DELETE' },
        );
        setView(saved);
      }
      toast.success('Standardlayout wiederhergestellt.');
    } catch (caught) {
      setError(
        caught instanceof ApiError
          ? caught.message
          : 'Das Briefpapier konnte nicht entfernt werden.',
      );
    }
  }

  async function copyAll() {
    setError(null);
    try {
      if (kind === 'invoice') {
        const saved = await api<DocumentLetterheadView>(
          '/api/admin/document-letterheads/invoice/copy',
          {
            method: 'POST',
          },
        );
        setView(saved);
      } else {
        const saved = await api<DocumentLetterheadView>(
          `/api/admin/document-letterheads/${kind}/copy`,
          { method: 'POST' },
        );
        setView(saved);
        const layout = await api<InvoiceLayoutView>('/api/admin/invoice-layout');
        setInvoice(layout);
      }
      toast.success('Briefpapier übernommen.');
    } catch (caught) {
      setError(
        caught instanceof ApiError
          ? caught.message
          : 'Das Briefpapier konnte nicht übernommen werden.',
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
      if (saved) setInvoice(saved);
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
      setInvoice(saved);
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
      setInvoice(saved);
      setFontDraft(null);
      toast.success('Schrift gespeichert.');
    } catch (caught) {
      setError(
        caught instanceof ApiError
          ? caught.message
          : 'Die Schrift konnte nicht gespeichert werden.',
      );
    }
  }

  const firstPresent =
    kind === 'invoice' ? invoice?.letterheadFirst != null : current?.letterheadFirst != null;
  const followPresent =
    kind === 'invoice' ? invoice?.letterheadFollow != null : current?.letterheadFollow != null;

  return (
    <section className="page">
      <header className="page-head">
        <div>
          <h1>Briefpapier</h1>
          <p className="muted">
            Briefpapier und Schrift für Rechnung, Briefe, Atteste, Einverständnisse und Rezepte. Die
            nächste erzeugte PDF verwendet den gespeicherten Stand.
          </p>
        </div>
      </header>
      {error ? <p className="banner error">{error}</p> : null}
      {loading ? <p className="muted">Briefpapier wird geladen …</p> : null}
      {!loading && view && invoice ? (
        <div>
          <div className="segmented" role="group" aria-label="Dokumentart">
            <button
              type="button"
              aria-pressed={kind === 'invoice'}
              className={kind === 'invoice' ? 'is-selected' : undefined}
              onClick={() => void chooseKind('invoice')}
            >
              Rechnung
            </button>
            {DOCUMENT_TEMPLATE_KINDS.map((entry) => (
              <button
                key={entry.key}
                type="button"
                aria-pressed={kind === entry.key}
                className={kind === entry.key ? 'is-selected' : undefined}
                onClick={() => void chooseKind(entry.key)}
              >
                {entry.label}
              </button>
            ))}
          </div>
          {kind === 'invoice' ? (
            <form
              className="logo-settings"
              onSubmit={(event) => {
                event.preventDefault();
                void saveInvoiceSize(size);
              }}
            >
              <div className="form-grid flat sized">
                <label className="field-medium">
                  Formatgröße
                  <select
                    value={size}
                    onChange={(event) => {
                      const next = event.target.value;
                      if (isInvoicePageSize(next)) setSizeDraft(next);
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
              <div className="form-actions">
                <button type="submit" className="button" disabled={!sizeChanged}>
                  Speichern
                </button>
              </div>
            </form>
          ) : current ? (
            <FormatFields key={current.kind} current={current} onSave={saveFormat} />
          ) : null}
          <LetterheadSlot
            title="Briefpapier, erste Seite"
            present={firstPresent}
            onFile={(file) => void upload('first', file)}
            onRemove={() => void remove('first')}
          />
          <LetterheadSlot
            title="Briefpapier, Folgeseiten"
            present={followPresent}
            hint="Ohne eigenes Briefpapier gilt das der ersten Seite."
            onFile={(file) => void upload('follow', file)}
            onRemove={() => void remove('follow')}
          />
          <div className="form-actions">
            <button type="button" className="button ghost" onClick={() => void copyAll()}>
              Für alle Dokumentarten übernehmen
            </button>
          </div>
          {kind === 'invoice' && invoice ? (
            <InvoiceLayoutEditor view={invoice} onSaved={setInvoice} />
          ) : current ? (
            <DocumentSpacingEditor
              current={current}
              practice={invoice.practice}
              sheet={sheet}
              onSheet={setSheet}
              onSave={(spacing) =>
                void saveFormat(
                  current.pageSize,
                  current.customWidthMm,
                  current.customHeightMm,
                  spacing,
                )
              }
            />
          ) : null}
          <div className="logo-settings">
            <p className="drop-zone-label">Schriften</p>
            <p className="muted">
              TrueType oder OpenType, höchstens 2 MB. Dieselbe Familie gilt für alle Dokumentarten.
            </p>
            <form
              onSubmit={(event) => {
                event.preventDefault();
                void selectFont(font === '' ? null : Number(font));
              }}
            >
              <div className="form-grid flat sized">
                <label className="field-long">
                  Schriftfamilie
                  <select value={font} onChange={(event) => setFontDraft(event.target.value)}>
                    <option value="">Standardschrift</option>
                    {families.map((family) => (
                      <option key={family.id} value={family.id}>
                        {family.label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <div className="form-actions">
                <button type="submit" className="button" disabled={!fontChanged}>
                  Speichern
                </button>
              </div>
            </form>
            {invoice.fonts.length > 0 ? (
              <ul className="font-list">
                {invoice.fonts.map((font) => (
                  <li key={font.id}>
                    <span>
                      {font.family} · {fontStyleLabel(font.style)} · {font.label}
                    </span>
                    {font.inUse ? (
                      <span className="muted">verwendet</span>
                    ) : (
                      <IconAction
                        danger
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
        </div>
      ) : null}
    </section>
  );
}

function FormatFields({
  current,
  onSave,
}: {
  current: DocumentLetterheadKindView;
  onSave: (
    pageSize: DocumentPageSize,
    customWidthMm: number | null,
    customHeightMm: number | null,
  ) => Promise<void>;
}) {
  const [pageSize, setPageSize] = useState<DocumentPageSize>(current.pageSize);
  const [width, setWidth] = useState(formatMm(current.customWidthMm));
  const [height, setHeight] = useState(formatMm(current.customHeightMm));

  useEffect(() => {
    setPageSize(current.pageSize);
    setWidth(formatMm(current.customWidthMm));
    setHeight(formatMm(current.customHeightMm));
  }, [current.pageSize, current.customWidthMm, current.customHeightMm]);

  const changed =
    pageSize !== current.pageSize ||
    (pageSize === 'custom' &&
      (width !== formatMm(current.customWidthMm) || height !== formatMm(current.customHeightMm)));
  useUnsavedChanges(changed);

  const allowed = allowedDocumentPageSizes(current.kind);

  return (
    <form
      className="logo-settings"
      onSubmit={(event) => {
        event.preventDefault();
        void (pageSize === 'custom'
          ? onSave('custom', parseMm(width), parseMm(height))
          : onSave(pageSize, null, null));
      }}
    >
      <div className="form-grid flat sized">
        <label className="field-medium">
          Formatgröße
          <select
            value={pageSize}
            onChange={(event) => setPageSize(event.target.value as DocumentPageSize)}
          >
            {DOCUMENT_PAGE_SIZES.filter((entry) => allowed.includes(entry.key)).map((entry) => (
              <option key={entry.key} value={entry.key}>
                {entry.label}
              </option>
            ))}
          </select>
        </label>
      </div>
      {pageSize === 'custom' ? (
        <div className="customer-form">
          <div className="form-grid sized">
            <label className="field-short">
              Höhe in mm
              <input
                inputMode="decimal"
                value={height}
                onChange={(event) => setHeight(event.target.value)}
              />
            </label>
            <label className="field-short">
              Breite in mm
              <input
                inputMode="decimal"
                value={width}
                onChange={(event) => setWidth(event.target.value)}
              />
            </label>
          </div>
        </div>
      ) : (
        <p className="muted">Aktuell {documentPageSizeLabel(current.pageSize)}.</p>
      )}
      <div className="form-actions">
        <button type="submit" className="button" disabled={!changed}>
          Speichern
        </button>
      </div>
    </form>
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
          <span>Briefpapier liegt vor.</span>
          <IconAction danger label={`${title} entfernen`} onClick={onRemove}>
            <Trash2 aria-hidden className="size-4" />
          </IconAction>
        </div>
      ) : (
        <p className="muted">
          {hint ?? 'Ohne Upload gilt das Standardlayout aus den Praxisdaten.'}
        </p>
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

const SPACING_FIELDS: Array<{ key: keyof DocumentSpacing; label: string }> = [
  { key: 'contentTopFirstMm', label: 'Inhaltsbeginn, erste Seite' },
  { key: 'contentTopFollowMm', label: 'Inhaltsbeginn, Folgeseiten' },
  { key: 'bottomGapFirstMm', label: 'Abstand zum Seitenende, erste Seite' },
  { key: 'bottomGapFollowMm', label: 'Abstand zum Seitenende, Folgeseiten' },
  { key: 'marginLeftMm', label: 'Rand links' },
  { key: 'marginRightMm', label: 'Rand rechts' },
];

function DocumentSpacingEditor({
  current,
  practice,
  sheet,
  onSheet,
  onSave,
}: {
  current: DocumentLetterheadKindView;
  practice: InvoiceLayoutView['practice'];
  sheet: 'first' | 'follow';
  onSheet: (sheet: 'first' | 'follow') => void;
  onSave: (spacing: DocumentSpacing) => void;
}) {
  const [draft, setDraft] = useState(() => spacingDraft(current));
  const stored = JSON.stringify(spacingDraft(current));
  useEffect(() => {
    setDraft(JSON.parse(stored) as Record<keyof DocumentSpacing, string>);
  }, [current.kind, stored]);
  useUnsavedChanges(JSON.stringify(draft) !== stored);
  const spacing = parseSpacing(draft);
  return (
    <div className="layout-admin">
      <form
        className="customer-form"
        onSubmit={(event) => {
          event.preventDefault();
          if (spacing) onSave(spacing);
        }}
      >
        <p className="drop-zone-label">Abstände</p>
        <div className="form-grid sized">
          {SPACING_FIELDS.map((field) => (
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
        <div className="form-actions">
          <button type="submit" className="button" disabled={!spacing}>
            Abstände speichern
          </button>
        </div>
      </form>
      <div>
        <div className="segmented" role="group" aria-label="Seite">
          <button
            type="button"
            aria-pressed={sheet === 'first'}
            className={sheet === 'first' ? 'is-selected' : undefined}
            onClick={() => onSheet('first')}
          >
            Erste Seite
          </button>
          <button
            type="button"
            aria-pressed={sheet === 'follow'}
            className={sheet === 'follow' ? 'is-selected' : undefined}
            onClick={() => onSheet('follow')}
          >
            Folgeseite
          </button>
        </div>
        <DocumentLetterheadPreview
          current={current}
          spacing={spacing ?? current}
          practice={practice}
          sheet={sheet}
        />
      </div>
    </div>
  );
}

function spacingDraft(current: DocumentLetterheadKindView): Record<keyof DocumentSpacing, string> {
  return {
    contentTopFirstMm: formatMm(current.contentTopFirstMm),
    contentTopFollowMm: formatMm(current.contentTopFollowMm),
    bottomGapFirstMm: formatMm(current.bottomGapFirstMm),
    bottomGapFollowMm: formatMm(current.bottomGapFollowMm),
    marginLeftMm: formatMm(current.marginLeftMm),
    marginRightMm: formatMm(current.marginRightMm),
  };
}

function parseSpacing(draft: Record<keyof DocumentSpacing, string>): DocumentSpacing | null {
  const spacing = {} as DocumentSpacing;
  for (const field of SPACING_FIELDS) {
    const parsed = Number(draft[field.key].trim().replace(',', '.'));
    if (!Number.isFinite(parsed)) return null;
    spacing[field.key] = parsed;
  }
  return spacing;
}

function formatMm(value: number | null): string {
  return value == null ? '' : value.toFixed(2).replace('.', ',');
}

function parseMm(value: string): number | null {
  const parsed = Number(value.trim().replace(',', '.'));
  return Number.isFinite(parsed) ? parsed : null;
}
