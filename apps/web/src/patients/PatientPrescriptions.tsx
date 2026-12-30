import { useEffect, useState, type FormEvent } from 'react';
import type { DocumentTemplateOption, PatientDocumentItem } from '@hp/shared';
import { ApiError, api } from '../api';
import { EmptyState } from '../components/empty-state';
import { PdfPreview } from '../documents/PdfPreview';
import { DocumentRows } from './DocumentRows';
import { FieldLabel, ValidatedForm } from '../components/validated-form';

export function PatientPrescriptions({ patientId }: { patientId: number }) {
  const [items, setItems] = useState<PatientDocumentItem[] | null>(null);
  const [templates, setTemplates] = useState<DocumentTemplateOption[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [templateId, setTemplateId] = useState('');
  const [title, setTitle] = useState('');
  const [text, setText] = useState('');
  const [pending, setPending] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    api<PatientDocumentItem[]>(`/api/patients/${patientId}/documents`, {
      signal: controller.signal,
    })
      .then(setItems)
      .catch((caught: unknown) => {
        if (caught instanceof DOMException && caught.name === 'AbortError') return;
        setError(
          caught instanceof ApiError ? caught.message : 'Die Rezepte sind nicht erreichbar.',
        );
      });
    return () => controller.abort();
  }, [patientId, reloadKey]);

  useEffect(() => {
    const controller = new AbortController();
    api<DocumentTemplateOption[]>('/api/document-templates/options?kind=prescription', {
      signal: controller.signal,
    })
      .then(setTemplates)
      .catch((caught: unknown) => {
        if (caught instanceof DOMException && caught.name === 'AbortError') return;
        setError(
          caught instanceof ApiError ? caught.message : 'Die Vorlagen sind nicht erreichbar.',
        );
      });
    return () => controller.abort();
  }, []);

  const prescriptions = (items ?? []).filter((item) => item.kind === 'prescription');

  const body = { templateId: templateId ? Number(templateId) : null, title, text };

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError(null);
    try {
      await api(`/api/patients/${patientId}/prescriptions`, {
        method: 'POST',
        body: JSON.stringify(body),
      });
      setTitle('');
      setText('');
      setReloadKey((current) => current + 1);
    } catch (caught: unknown) {
      setError(caught instanceof ApiError ? caught.message : 'Das Rezept wurde nicht erzeugt.');
    } finally {
      setPending(false);
    }
  }

  return (
    <section>
      <h2>Rezepte</h2>
      {error ? <p className="banner error">{error}</p> : null}
      <ValidatedForm className="form-grid flat" onSubmit={onSubmit}>
        <label className="span-2">
          <FieldLabel>Vorlage</FieldLabel>
          <select value={templateId} onChange={(event) => setTemplateId(event.target.value)}>
            <option value="">Ohne Vorlage</option>
            {templates.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        </label>
        <label className="span-2">
          <FieldLabel>Titel</FieldLabel>
          <input
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            required
            maxLength={200}
          />
        </label>
        <label className="span-2">
          <FieldLabel>Text</FieldLabel>
          <textarea
            value={text}
            onChange={(event) => setText(event.target.value)}
            required={!templateId}
          />
        </label>
        <p className="field-help span-2">
          {templateId
            ? 'Der Text ersetzt {{text}} oder wird an die Vorlage angehängt.'
            : 'Ohne Vorlage ist der Text der Inhalt. Platzhalter für Patient und Praxis bleiben möglich.'}
        </p>
        <div className="span-2 form-actions">
          <PdfPreview
            path={`/api/patients/${patientId}/prescriptions/preview`}
            title="Vorschau des Rezepts"
            disabled={pending}
            body={() => body}
          />
          <button className="button" type="submit" disabled={pending}>
            {pending ? 'Wird erzeugt …' : 'Rezept erstellen'}
          </button>
        </div>
      </ValidatedForm>
      {!items ? <p className="muted">Rezepte werden geladen …</p> : null}
      <DocumentRows
        patientId={patientId}
        items={prescriptions}
        onReleased={(saved) =>
          setItems((current) => current?.map((row) => (row.id === saved.id ? saved : row)) ?? null)
        }
        onTitled={(saved) =>
          setItems((current) => current?.map((row) => (row.id === saved.id ? saved : row)) ?? null)
        }
        onRemoved={(id) => setItems((current) => current?.filter((row) => row.id !== id) ?? null)}
        onError={setError}
      />
      {items && prescriptions.length === 0 ? (
        <EmptyState title="Noch keine Rezepte">
          Erstellte Rezepte dieses Patienten erscheinen hier als PDF.
        </EmptyState>
      ) : null}
    </section>
  );
}
