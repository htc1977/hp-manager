import { useEffect, useState, type FormEvent } from 'react';
import {
  DOCUMENT_TEMPLATE_BODY_MAX,
  templateUsesExtraText,
  type DocumentTemplateOption,
  type PatientDocumentItem,
  type PracticeRecord,
} from '@hp/shared';
import { toast } from 'sonner';
import { ApiError, api } from '../api';
import { useFormGuard, useUnsavedChanges } from '../components/unsaved-changes';
import { MarkdownEditor } from '../editor/MarkdownEditor';
import { NO_INSERTS } from '../templates/placeholders';
import { EmptyState } from '../components/empty-state';
import { DropZone } from '../components/drop-zone';
import { PdfPreview } from '../documents/PdfPreview';
import { practiceUnkept } from '../template-preview';
import { DocumentRows } from './DocumentRows';
import { TemplateTextPreview } from './TemplateTextPreview';
import { FieldLabel, ValidatedForm } from '../components/validated-form';
import { CreateAction, FormActions, Panel } from '../components/page-layout';
import { CREATE_LABELS } from '../components/labels';
import { SwitchField } from '../components/switch';

const DOCUMENT_ACCEPT =
  'application/pdf,image/png,image/jpeg,text/plain,text/markdown,.pdf,.png,.jpg,.jpeg,.txt,.md,.markdown';

export function PatientDocuments({
  patientId,
  locked = false,
}: {
  patientId: number;
  locked?: boolean;
}) {
  const [items, setItems] = useState<PatientDocumentItem[] | null>(null);
  const [templates, setTemplates] = useState<DocumentTemplateOption[] | null>(null);
  const [practice, setPractice] = useState<PracticeRecord | null>(null);
  const [practiceLoaded, setPracticeLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [pending, setPending] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [templateId, setTemplateId] = useState('');
  const [generatedTitle, setGeneratedTitle] = useState('');
  const [extra, setExtra] = useState('');
  const [appliedName, setAppliedName] = useState('');
  const [editorKey, setEditorKey] = useState(0);
  const [uploadReleased, setUploadReleased] = useState(false);
  const [generateReleased, setGenerateReleased] = useState(false);

  function clear() {
    setTemplateId('');
    setGeneratedTitle('');
    setAppliedName('');
    setExtra('');
    setGenerateReleased(false);
    setEditorKey((key) => key + 1);
  }

  useUnsavedChanges(title.trim() !== '', () => setTitle(''));

  const guard = useFormGuard({ templateId, generatedTitle, extra, generateReleased }, (saved) => {
    setTemplateId(saved.templateId);
    setGeneratedTitle(saved.generatedTitle);
    setAppliedName(templates?.find((item) => String(item.id) === saved.templateId)?.name ?? '');
    setExtra(saved.extra);
    setGenerateReleased(saved.generateReleased);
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
          caught instanceof ApiError ? caught.message : 'Die Dokumente sind nicht erreichbar.',
        );
      });
    return () => controller.abort();
  }, [patientId, reloadKey]);

  useEffect(() => {
    const controller = new AbortController();
    Promise.all([
      api<DocumentTemplateOption[]>('/api/document-templates/options', {
        signal: controller.signal,
      }),
      api<PracticeRecord>('/api/practice', { signal: controller.signal }),
    ])
      .then(([rows, loaded]) => {
        setTemplates(rows.filter((row) => row.kind !== 'prescription'));
        setPractice(loaded);
        setPracticeLoaded(true);
      })
      .catch((caught: unknown) => {
        if (caught instanceof DOMException && caught.name === 'AbortError') return;
        setTemplates([]);
        setError(
          caught instanceof ApiError ? caught.message : 'Die Vorlagen sind nicht erreichbar.',
        );
      });
    return () => controller.abort();
  }, []);

  const selected = templates?.find((item) => String(item.id) === templateId) ?? null;
  const documents = (items ?? []).filter((item) => item.kind !== 'prescription');

  function chooseTemplate(nextId: string) {
    const next = templates?.find((item) => String(item.id) === nextId);
    setTemplateId(nextId);
    setGeneratedTitle((current) => {
      if (!current.trim() || current === appliedName) return next?.name ?? '';
      return current;
    });
    setAppliedName(next?.name ?? '');
  }

  async function uploadFile(file: File) {
    setPending(true);
    setError(null);
    const form = new FormData();
    form.set('title', title);
    form.set('released', uploadReleased ? 'true' : 'false');
    form.set('file', file);
    try {
      await api(`/api/patients/${patientId}/documents`, { method: 'POST', body: form });
      setTitle('');
      setUploadReleased(false);
      toast.success('Dokument hochgeladen.');
      setReloadKey((current) => current + 1);
    } catch (caught: unknown) {
      setError(
        caught instanceof ApiError ? caught.message : 'Das Dokument wurde nicht gespeichert.',
      );
    } finally {
      setPending(false);
    }
  }

  function generateBody(id: number) {
    return { templateId: id, title: generatedTitle, text: extra, released: generateReleased };
  }

  async function onGenerate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected) {
      setError('Die Vorlage fehlt.');
      return;
    }
    setPending(true);
    setError(null);
    try {
      await api(`/api/patients/${patientId}/documents/from-template`, {
        method: 'POST',
        body: JSON.stringify(generateBody(selected.id)),
      });
      clear();
      guard.markSaved({
        templateId: '',
        generatedTitle: '',
        extra: '',
        generateReleased: false,
      });
      toast.success('Dokument erzeugt.');
      setReloadKey((current) => current + 1);
    } catch (caught: unknown) {
      setError(caught instanceof ApiError ? caught.message : 'Das Dokument wurde nicht erzeugt.');
    } finally {
      setPending(false);
    }
  }

  return (
    <section className="sections">
      <Panel
        title="Dokumente"
        actions={
          locked ? null : (
            <CreateAction
              kind="document"
              jumpTo={templates?.length === 0 ? 'document-upload' : 'document-create'}
            />
          )
        }
      >
        {documents.length > 0 ? (
          <p className="muted">Die Freigabe für das Portal speichert sofort.</p>
        ) : null}
        {error ? <p className="banner error">{error}</p> : null}
        {practiceLoaded && practiceUnkept(practice) ? (
          <p className="banner note">
            Die Praxisdaten sind noch nicht gepflegt. Dokumente tragen sonst nur „Praxis“ als
            Absender.
          </p>
        ) : null}
        {!items ? <p className="muted">Dokumente werden geladen …</p> : null}
        <DocumentRows
          patientId={patientId}
          items={documents}
          onReleased={(saved) =>
            setItems(
              (current) => current?.map((row) => (row.id === saved.id ? saved : row)) ?? null,
            )
          }
          onRemoved={(id) => setItems((current) => current?.filter((row) => row.id !== id) ?? null)}
          onError={setError}
        />
        {items && documents.length === 0 ? (
          <EmptyState title="Noch keine Dokumente">
            Dokumente aus Vorlagen und hochgeladene Dateien dieses Patienten erscheinen hier.
          </EmptyState>
        ) : null}
      </Panel>
      <Panel id="document-create" title={CREATE_LABELS.document}>
        {locked ? (
          <p className="muted">
            Solange eine Löschung vorgemerkt ist, entsteht kein neues Dokument.
          </p>
        ) : templates === null ? (
          <p className="muted">Vorlagen werden geladen …</p>
        ) : templates.length === 0 ? (
          <p className="muted">Keine aktive Vorlage für Brief, Attest oder Einverständnis.</p>
        ) : (
          <ValidatedForm className="form-grid flat" onSubmit={onGenerate}>
            <label className="span-2">
              <FieldLabel>Vorlage</FieldLabel>
              <select
                value={templateId}
                onChange={(event) => chooseTemplate(event.target.value)}
                required
              >
                <option value="">Bitte wählen</option>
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
                value={generatedTitle}
                onChange={(event) => setGeneratedTitle(event.target.value)}
                required
                maxLength={200}
              />
            </label>
            <MarkdownEditor
              key={editorKey}
              area="vorlagen"
              className="span-2"
              label="Zusatztext"
              maxLength={DOCUMENT_TEMPLATE_BODY_MAX}
              inserts={NO_INSERTS}
              onChange={setExtra}
            />
            {selected && templateUsesExtraText(selected.body) ? (
              <p className="field-help span-2">
                Der Zusatztext ersetzt {'{{text}}'} in der Vorlage.
              </p>
            ) : (
              <p className="field-help span-2">
                Enthält die Vorlage keinen Platzhalter für den Zusatztext, wird er am Ende angefügt.
              </p>
            )}
            {selected ? (
              <TemplateTextPreview patientId={patientId} templateId={selected.id} text={extra} />
            ) : null}
            <SwitchField
              className="span-2"
              checked={generateReleased}
              label="Im Portal freigeben"
              onChange={setGenerateReleased}
            />
            <FormActions
              className="span-2"
              mode="create"
              saving={pending}
              savingLabel="Wird erzeugt …"
              onCancel={() => void guard.cancel(clear)}
            >
              <PdfPreview
                path={`/api/patients/${patientId}/documents/from-template/preview`}
                title="Vorschau des Dokuments"
                disabled={pending}
                body={() => (selected ? generateBody(selected.id) : 'Die Vorlage fehlt.')}
              />
            </FormActions>
          </ValidatedForm>
        )}
      </Panel>
      <Panel id="document-upload" title="Hochladen">
        {locked ? (
          <p className="muted">
            Solange eine Löschung vorgemerkt ist, kommt kein neues Dokument dazu.
          </p>
        ) : (
          <>
            <div className="form-grid flat">
              <label className="span-2">
                Titel
                <input
                  value={title}
                  onChange={(event) => setTitle(event.target.value)}
                  maxLength={200}
                />
              </label>
              <SwitchField
                className="span-2"
                checked={uploadReleased}
                label="Im Portal freigeben"
                onChange={setUploadReleased}
              />
            </div>
            <DropZone
              label="Dokument hochladen"
              hint="PDF, PNG, JPEG, Text oder Markdown hier ablegen oder auswählen. Höchstens 15 MiB. Ohne Titel gilt der Dateiname."
              accept={DOCUMENT_ACCEPT}
              disabled={pending}
              onFile={(file) => void uploadFile(file)}
            />
          </>
        )}
      </Panel>
    </section>
  );
}
