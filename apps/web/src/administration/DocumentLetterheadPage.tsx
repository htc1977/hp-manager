import { Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  DOCUMENT_PAGE_SIZES,
  DOCUMENT_TEMPLATE_KINDS,
  INVOICE_PAGE_SIZES,
  allowedDocumentPageSizes,
  documentLetterheadError,
  documentPageSizeLabel,
  fontFamilyOptions,
  fontStyleLabel,
  isInvoicePageSize,
  type DocumentLetterheadKindView,
  type DocumentLetterheadView,
  type DocumentPageSize,
  type DocumentTemplateKind,
  type InvoiceLayoutView,
  type InvoicePageSize,
} from '@hp/shared';
import { toast } from 'sonner';
import { ApiError, api } from '../api';
import { DropZone } from '../components/drop-zone';
import { IconAction } from '../components/icon-action';

type KindTab = DocumentTemplateKind | 'invoice';

export function DocumentLetterheadPage() {
  const [view, setView] = useState<DocumentLetterheadView | null>(null);
  const [invoice, setInvoice] = useState<InvoiceLayoutView | null>(null);
  const [kind, setKind] = useState<KindTab>('invoice');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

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

  async function saveFormat(
    next: DocumentPageSize,
    customWidthMm: number | null,
    customHeightMm: number | null,
  ) {
    if (!current || kind === 'invoice') return;
    const layout = {
      kind: current.kind,
      pageSize: next,
      customWidthMm: next === 'custom' ? customWidthMm : null,
      customHeightMm: next === 'custom' ? customHeightMm : null,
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
      const saved = await api<InvoiceLayoutView>('/api/admin/invoice-layout', {
        method: 'PUT',
        body: JSON.stringify({ ...invoice.layout, pageSize: next }),
      });
      setInvoice(saved);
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
              onClick={() => setKind('invoice')}
            >
              Rechnung
            </button>
            {DOCUMENT_TEMPLATE_KINDS.map((entry) => (
              <button
                key={entry.key}
                type="button"
                aria-pressed={kind === entry.key}
                className={kind === entry.key ? 'is-selected' : undefined}
                onClick={() => setKind(entry.key)}
              >
                {entry.label}
              </button>
            ))}
          </div>
          {kind === 'invoice' ? (
            <div className="logo-settings">
              <label>
                Formatgröße
                <select
                  value={invoice.layout.pageSize}
                  onChange={(event) => {
                    const next = event.target.value;
                    if (isInvoicePageSize(next)) void saveInvoiceSize(next);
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
          <p className="toolbar">
            <button type="button" className="button ghost" onClick={() => void copyAll()}>
              Für alle Dokumentarten übernehmen
            </button>
          </p>
          <div className="logo-settings">
            <p className="drop-zone-label">Schriften</p>
            <p className="muted">
              TrueType oder OpenType, höchstens 2 MB. Dieselbe Familie gilt für alle Dokumentarten.
            </p>
            <label>
              Schriftfamilie
              <select
                value={invoice.fontId ?? ''}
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
  }, [current]);

  const allowed = allowedDocumentPageSizes(current.kind);

  return (
    <div className="logo-settings">
      <label>
        Formatgröße
        <select
          value={pageSize}
          onChange={(event) => {
            const next = event.target.value as DocumentPageSize;
            setPageSize(next);
            if (next !== 'custom') void onSave(next, null, null);
          }}
        >
          {DOCUMENT_PAGE_SIZES.filter((entry) => allowed.includes(entry.key)).map((entry) => (
            <option key={entry.key} value={entry.key}>
              {entry.label}
            </option>
          ))}
        </select>
      </label>
      {pageSize === 'custom' ? (
        <form
          className="customer-form"
          onSubmit={(event) => {
            event.preventDefault();
            void onSave('custom', parseMm(width), parseMm(height));
          }}
        >
          <div className="form-grid measures">
            <label>
              Höhe in mm
              <input
                inputMode="decimal"
                value={height}
                onChange={(event) => setHeight(event.target.value)}
              />
            </label>
            <label>
              Breite in mm
              <input
                inputMode="decimal"
                value={width}
                onChange={(event) => setWidth(event.target.value)}
              />
            </label>
          </div>
          <div className="form-actions">
            <button type="submit" className="button">
              Eigene Größe speichern
            </button>
          </div>
        </form>
      ) : (
        <p className="muted">Aktuell {documentPageSizeLabel(current.pageSize)}.</p>
      )}
    </div>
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
          <IconAction label={`${title} entfernen`} onClick={onRemove}>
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

function formatMm(value: number | null): string {
  return value == null ? '' : value.toFixed(2).replace('.', ',');
}

function parseMm(value: string): number | null {
  const parsed = Number(value.trim().replace(',', '.'));
  return Number.isFinite(parsed) ? parsed : null;
}
