import { ArrowLeft, ChevronRight } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import {
  fontFamilyOptions,
  fontStyleLabel,
  usedFontFaceIds,
  type InvoiceLayoutView,
  type PracticeFontInfo,
} from '@hp/shared';
import { toast } from 'sonner';
import { ApiError, api } from '../api';
import { DropZone } from '../components/drop-zone';
import { DangerAction } from '../components/danger-action';
import { useUnsavedChanges } from '../components/unsaved-changes';
import { parseKindTab } from './letterhead-form';

const SAMPLE = 'Praxis für Naturheilkunde 0123456789';
const faceFamily = (id: number) => `hp-font-${id}`;

function useFontFaces(ids: string) {
  useEffect(() => {
    const faces = ids
      .split(',')
      .filter(Boolean)
      .map(
        (id) => new FontFace(faceFamily(Number(id)), `url(/api/admin/invoice-layout/fonts/${id})`),
      );
    for (const face of faces) {
      document.fonts.add(face);
      face.load().catch(() => undefined);
    }
    return () => faces.forEach((face) => document.fonts.delete(face));
  }, [ids]);
}

export function FontsPage() {
  const [params] = useSearchParams();
  const back = `/administration/briefpapier?art=${parseKindTab(params.get('art'))}`;
  const [view, setView] = useState<InvoiceLayoutView | null>(null);
  const [draft, setDraft] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    api<InvoiceLayoutView>('/api/admin/invoice-layout', { signal: controller.signal })
      .then(setView)
      .catch((caught: unknown) => {
        if (caught instanceof DOMException && caught.name === 'AbortError') return;
        setError(
          caught instanceof ApiError ? caught.message : 'Die Schriften sind nicht erreichbar.',
        );
      });
    return () => controller.abort();
  }, []);

  const fonts = view?.fonts ?? [];
  const families = fontFamilyOptions(fonts);
  const active = families.find(
    (family) => view?.fontId != null && family.memberIds.includes(view.fontId),
  );
  const stored = active ? String(active.id) : '';
  const chosen =
    draft !== null && (draft === '' || families.some((family) => String(family.id) === draft))
      ? draft
      : stored;
  const dirty = chosen !== stored;
  const used = usedFontFaceIds(fonts, view?.fontId ?? null);
  useUnsavedChanges(dirty, () => setDraft(null));
  useFontFaces(families.map((family) => family.id).join(','));

  async function run(action: () => Promise<void>, success: string, failure: string) {
    setError(null);
    setBusy(true);
    try {
      await action();
      toast.success(success);
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : failure);
    } finally {
      setBusy(false);
    }
  }

  const select = () =>
    run(
      async () => {
        setView(
          await api<InvoiceLayoutView>('/api/admin/invoice-layout/font', {
            method: 'PUT',
            body: JSON.stringify({ fontId: chosen === '' ? null : Number(chosen) }),
          }),
        );
        setDraft(null);
      },
      'Schrift gespeichert.',
      'Die Schrift konnte nicht gespeichert werden.',
    );

  const remove = (id: number) =>
    run(
      async () =>
        setView(
          await api<InvoiceLayoutView>(`/api/admin/invoice-layout/fonts/${id}`, {
            method: 'DELETE',
          }),
        ),
      'Schrift gelöscht.',
      'Die Schrift konnte nicht gelöscht werden.',
    );

  const upload = (files: File[]) =>
    run(
      async () => {
        for (const file of files) {
          const body = new FormData();
          body.set('file', file);
          setView(
            await api<InvoiceLayoutView>('/api/admin/invoice-layout/fonts', {
              method: 'POST',
              body,
            }),
          );
        }
      },
      files.length === 1 ? 'Schrift gespeichert.' : 'Schriften gespeichert.',
      'Die Schrift konnte nicht gespeichert werden.',
    );

  const radio = (value: string, label: string) => (
    <label className="checkline font-choice">
      <input
        type="radio"
        name="font-family"
        checked={chosen === value}
        onChange={() => setDraft(value)}
      />
      <strong>{label}</strong>
      {stored === value ? <span className="pill">Aktiv</span> : null}
    </label>
  );

  return (
    <section className="page">
      <header className="page-head">
        <div className="page-title">
          <Link
            className="icon-button back-button"
            to={back}
            aria-label="Zurück zum Briefpapier"
            title="Zurück zum Briefpapier"
          >
            <ArrowLeft className="size-5" aria-hidden />
          </Link>
          <div>
            <p className="crumb">
              <Link to={back}>Briefpapier</Link>
            </p>
            <h1>Schriften</h1>
            <p className="muted">
              Die gewählte Schrift gilt für alle Dokumente: Rechnungen, Briefe, Atteste,
              Einverständnisse und Rezepte.
            </p>
          </div>
        </div>
      </header>
      {error ? (
        <p className="banner error" role="alert">
          {error}
        </p>
      ) : null}
      {!view && !error ? <p className="muted">Schriften werden geladen …</p> : null}
      {view ? (
        <div className="sections">
          <form
            className="panel stack"
            onSubmit={(event) => {
              event.preventDefault();
              void select();
            }}
          >
            <h2>Schriftfamilien</h2>
            <ul className="font-families">
              <li>
                <div className="font-family">
                  {radio('', 'Standardschrift')}
                  <span
                    className="font-sample"
                    style={{ fontFamily: 'Helvetica, Arial, sans-serif' }}
                  >
                    {SAMPLE}
                  </span>
                </div>
              </li>
              {families.map((family) => {
                const members = fonts
                  .filter((font) => family.memberIds.includes(font.id))
                  .sort((a, b) => a.weight - b.weight || a.id - b.id);
                return (
                  <li key={family.id}>
                    <div className="font-family">
                      {radio(String(family.id), family.label)}
                      <span
                        className="font-sample"
                        style={{ fontFamily: `${faceFamily(family.id)}, sans-serif` }}
                      >
                        {SAMPLE}
                      </span>
                    </div>
                    <details className="measure-group font-faces">
                      <summary>
                        <ChevronRight aria-hidden className="size-4" />
                        {members.length === 1 ? '1 Schnitt' : `${members.length} Schnitte`}
                      </summary>
                      {active === family ? (
                        <p className="field-help">
                          Schnitte der aktiven Familie lassen sich nicht löschen.
                        </p>
                      ) : null}
                      <ul>
                        {members.map((font) => (
                          <Face
                            key={font.id}
                            font={font}
                            used={used.has(font.id)}
                            busy={busy}
                            onRemove={() => void remove(font.id)}
                          />
                        ))}
                      </ul>
                    </details>
                  </li>
                );
              })}
            </ul>
            <div className="form-actions">
              <button type="submit" className="button" disabled={!dirty || busy}>
                Speichern
              </button>
            </div>
          </form>
          <section className="panel stack">
            <h2>Schriften hochladen</h2>
            <DropZone
              compact
              label="Schriftdateien hochladen"
              hint="TTF oder OTF hier ablegen oder auswählen. Höchstens 2 MB je Datei."
              accept=".ttf,.otf,font/ttf,font/otf,application/font-sfnt"
              multiple
              disabled={busy}
              onFiles={(files) => void upload(files)}
            />
          </section>
        </div>
      ) : null}
    </section>
  );
}

function Face({
  font,
  used,
  busy,
  onRemove,
}: {
  font: PracticeFontInfo;
  used: boolean;
  busy: boolean;
  onRemove: () => void;
}) {
  return (
    <li>
      <span>
        {font.faceName || fontStyleLabel(font.style)} <span className="muted">· {font.label}</span>
      </span>
      {used ? <span className="pill">verwendet</span> : null}
      {font.inUse ? null : (
        <DangerAction
          kind="delete"
          iconFor={font.label}
          disabled={busy}
          confirm={{
            title: 'Schrift löschen?',
            description: `Die Schrift „${font.label}“ wird endgültig gelöscht und steht für Dokumente nicht mehr zur Auswahl.`,
          }}
          onConfirm={onRemove}
        />
      )}
    </li>
  );
}
