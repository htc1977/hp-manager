import { useEffect, useState, type FormEvent } from 'react';
import {
  DOCUMENT_TEMPLATE_BODY_MAX,
  canAdminister,
  type DocumentTemplateOption,
  type PatientDocumentItem,
} from '@hp/shared';
import { Link } from 'react-router';
import { useAuth } from '../auth/auth-context';
import { toast } from 'sonner';
import { ApiError, api } from '../api';
import { useFormGuard } from '../components/unsaved-changes';
import { MarkdownEditor } from '../editor/MarkdownEditor';
import { NO_INSERTS, PRESCRIPTION_INSERTS } from '../templates/placeholders';
import { EmptyState } from '../components/empty-state';
import { PdfPreview } from '../documents/PdfPreview';
import { DocumentRows } from './DocumentRows';
import { FieldLabel, ValidatedForm } from '../components/validated-form';
import { CreateAction, FormActions, Panel } from '../components/page-layout';
import { CREATE_LABELS } from '../components/labels';
import { SwitchField } from '../components/switch';

export function PatientPrescriptions({
  patientId,
  locked = false,
}: {
  patientId: number;
  locked?: boolean;
}) {
  const { user } = useAuth();
  const isAdmin = user ? canAdminister(user.role) : false;
  const [items, setItems] = useState<PatientDocumentItem[] | null>(null);
  const [templates, setTemplates] = useState<DocumentTemplateOption[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [templateId, setTemplateId] = useState('');
  const [title, setTitle] = useState('');
  const [text, setText] = useState('');
  const [pending, setPending] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [editorKey, setEditorKey] = useState(0);
  const [released, setReleased] = useState(false);
  const guard = useFormGuard({ templateId, title, text, released }, (saved) => {
    setTemplateId(saved.templateId);
    setTitle(saved.title);
    setText(saved.text);
    setReleased(saved.released);
    setEditorKey((key) => key + 1);
  });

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

  const body = { templateId: templateId ? Number(templateId) : null, title, text, released };

  function clear() {
    setTemplateId('');
    setTitle('');
    setText('');
    setReleased(false);
    setEditorKey((key) => key + 1);
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError(null);
    try {
      await api(`/api/patients/${patientId}/prescriptions`, {
        method: 'POST',
        body: JSON.stringify(body),
      });
      clear();
      guard.markSaved({ templateId: '', title: '', text: '', released: false });
      toast.success('Rezept erstellt.');
      setReloadKey((current) => current + 1);
    } catch (caught: unknown) {
      setError(caught instanceof ApiError ? caught.message : 'Das Rezept wurde nicht erzeugt.');
    } finally {
      setPending(false);
    }
  }

  return (
    <section className="sections">
      <Panel
        title="Rezepte"
        actions={locked ? null : <CreateAction kind="prescription" jumpTo="prescription-create" />}
      >
        {prescriptions.length > 0 ? (
          <p className="muted">Die Freigabe für das Portal speichert sofort.</p>
        ) : null}
        {error ? <p className="banner error">{error}</p> : null}
        {!items && !error ? <p className="muted">Rezepte werden geladen …</p> : null}
        <DocumentRows
          patientId={patientId}
          items={prescriptions}
          onReleased={(saved) =>
            setItems(
              (current) => current?.map((row) => (row.id === saved.id ? saved : row)) ?? null,
            )
          }
          onRemoved={(id) => setItems((current) => current?.filter((row) => row.id !== id) ?? null)}
          onError={setError}
        />
        {items && prescriptions.length === 0 ? (
          <EmptyState title="Noch keine Rezepte">
            Erstellte Rezepte dieses Patienten erscheinen hier als PDF.
          </EmptyState>
        ) : null}
      </Panel>
      <Panel id="prescription-create" title={CREATE_LABELS.prescription}>
        {locked ? (
          <p className="muted">Solange eine Löschung vorgemerkt ist, entsteht kein neues Rezept.</p>
        ) : (
          <>
            {templates?.length === 0 ? (
              <p className="banner note">
                Es gibt keine aktive Rezeptvorlage. Das Rezept lässt sich ohne Vorlage aus Titel und
                Text erstellen.
                {isAdmin ? (
                  <>
                    {' '}
                    <Link className="text-link" to="/administration/vorlagen?kind=prescription">
                      Rezeptvorlagen verwalten
                    </Link>
                  </>
                ) : null}
              </p>
            ) : null}
            <ValidatedForm className="form-grid flat" onSubmit={onSubmit}>
              <label className="span-2">
                <FieldLabel>Vorlage</FieldLabel>
                <select value={templateId} onChange={(event) => setTemplateId(event.target.value)}>
                  <option value="">Ohne Vorlage</option>
                  {(templates ?? []).map((item) => (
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
              <MarkdownEditor
                key={editorKey}
                area="vorlagen"
                className="span-2"
                label="Text"
                content={templateId ? undefined : text}
                maxLength={DOCUMENT_TEMPLATE_BODY_MAX}
                inserts={templateId ? NO_INSERTS : PRESCRIPTION_INSERTS}
                onChange={setText}
              />
              <p className="field-help span-2">
                {templateId
                  ? 'Enthält die Vorlage keinen Platzhalter für den Zusatztext, wird er am Ende angefügt.'
                  : 'Ohne Vorlage ist der Text der Inhalt. Platzhalter für Patient und Praxis bleiben möglich.'}
              </p>
              <SwitchField
                className="span-2"
                checked={released}
                label="Im Portal freigeben"
                onChange={setReleased}
              />
              <FormActions
                className="span-2"
                mode="create"
                saving={pending}
                savingLabel="Wird erzeugt …"
                onCancel={() => void guard.cancel(clear)}
              >
                <PdfPreview
                  path={`/api/patients/${patientId}/prescriptions/preview`}
                  title="Vorschau des Rezepts"
                  disabled={pending}
                  body={() => body}
                />
              </FormActions>
            </ValidatedForm>
          </>
        )}
      </Panel>
    </section>
  );
}
