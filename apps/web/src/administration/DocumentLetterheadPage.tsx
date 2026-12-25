import { Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  DOCUMENT_PAGE_SIZES,
  DOCUMENT_TEMPLATE_KINDS,
  allowedDocumentPageSizes,
  documentLetterheadError,
  documentPageSizeLabel,
  type DocumentLetterheadKindView,
  type DocumentLetterheadView,
  type DocumentPageSize,
  type DocumentTemplateKind,
} from '@hp/shared';
import { toast } from 'sonner';
import { ApiError, api } from '../api';
import { DropZone } from '../components/drop-zone';
import { IconAction } from '../components/icon-action';

export function DocumentLetterheadPage() {
  const [view, setView] = useState<DocumentLetterheadView | null>(null);
  const [kind, setKind] = useState<DocumentTemplateKind>('letter');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    api<DocumentLetterheadView>('/api/admin/document-letterheads', { signal: controller.signal })
      .then(setView)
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

  async function saveFormat(
    next: DocumentPageSize,
    customWidthMm: number | null,
    customHeightMm: number | null,
  ) {
    if (!current) return;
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

  async function upload(slot: 'first' | 'follow', file: File) {
    setError(null);
    const body = new FormData();
    body.set('file', file);
    try {
      const saved = await api<DocumentLetterheadView>(
        `/api/admin/document-letterheads/${kind}/${slot}`,
        { method: 'POST', body },
      );
      setView(saved);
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
      const saved = await api<DocumentLetterheadView>(
        `/api/admin/document-letterheads/${kind}/${slot}`,
        { method: 'DELETE' },
      );
      setView(saved);
      toast.success('Standardlayout wiederhergestellt.');
    } catch (caught) {
      setError(
        caught instanceof ApiError
          ? caught.message
          : 'Das Briefpapier konnte nicht entfernt werden.',
      );
    }
  }

  return (
    <section className="page">
      <header className="page-head">
        <div>
          <h1>Briefpapier</h1>
          <p className="muted">
            Vorlagen für Briefe, Atteste, Einverständnisse und Rezepte. Die nächste erzeugte PDF
            verwendet den gespeicherten Stand. Die Schriftfamilie kommt aus dem Rechnungslayout.
          </p>
        </div>
      </header>
      {error ? <p className="banner error">{error}</p> : null}
      {loading ? <p className="muted">Briefpapier wird geladen …</p> : null}
      {!loading && view && current ? (
        <div>
          <div className="segmented" role="group" aria-label="Dokumentart">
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
          <FormatFields key={current.kind} current={current} onSave={saveFormat} />
          <LetterheadSlot
            title="Briefpapier, erste Seite"
            present={current.letterheadFirst !== null}
            onFile={(file) => void upload('first', file)}
            onRemove={() => void remove('first')}
          />
          <LetterheadSlot
            title="Briefpapier, Folgeseiten"
            present={current.letterheadFollow !== null}
            hint="Ohne eigenes Briefpapier gilt das der ersten Seite."
            onFile={(file) => void upload('follow', file)}
            onRemove={() => void remove('follow')}
          />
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
