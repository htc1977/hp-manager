import { useEffect, useState, type FormEvent } from 'react';
import type { PatientDocumentItem, PatientDocumentListItem } from '@hp/shared';
import { useNavigate, useParams } from 'react-router';
import { toast } from 'sonner';
import { ApiError, api } from '../api';
import { DangerAction } from '../components/danger-action';
import { Fact, FormActions, PageHead, RecordPanel } from '../components/page-layout';
import { useFormGuard } from '../components/unsaved-changes';
import { FieldLabel, ValidatedForm } from '../components/validated-form';
import { DocumentViewer } from '../documents/DocumentViewer';
import { downloadPortalFile } from '../portal/download';
import { documentKindText, documentNoun } from './DocumentRows';
import { formatGermanTimestamp } from './format';
import { routeId, useRecordTrail } from './record-trail';
import { documentTab } from './tabs';

export function DocumentViewPage() {
  const { id, documentId } = useParams();
  const navigate = useNavigate();
  const [item, setItem] = useState<PatientDocumentListItem | null>(null);
  const [patientName, setPatientName] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const trail = useRecordTrail({
    patientId: routeId(id),
    patientName,
    tab: documentTab(item?.kind),
  });

  useEffect(() => {
    const controller = new AbortController();
    api<PatientDocumentListItem[]>(`/api/patients/${id}/documents`, { signal: controller.signal })
      .then((rows) => {
        setPatientName(rows[0]?.patientName ?? null);
        const found = rows.find((row) => String(row.id) === documentId) ?? null;
        if (!found) {
          setError('Dokument nicht gefunden.');
          setItem(null);
          return;
        }
        setItem(found);
      })
      .catch((caught: unknown) => {
        if (caught instanceof DOMException && caught.name === 'AbortError') return;
        setError(
          caught instanceof ApiError ? caught.message : 'Das Dokument ist nicht erreichbar.',
        );
      });
    return () => controller.abort();
  }, [id, documentId]);

  return (
    <section className="page">
      <PageHead title={item?.title ?? 'Dokument'} back={trail.back} crumbs={trail.crumbs} />
      {error ? <p className="banner error">{error}</p> : null}
      {!item && !error ? <p className="muted">Dokument wird geladen …</p> : null}
      {item ? (
        <RecordPanel
          title={documentNoun(item)}
          editing={editing}
          onEdit={() => setEditing(true)}
          form={
            <TitleForm
              path={`/api/patients/${id}/documents/${item.id}`}
              initial={item.title}
              onCancel={() => setEditing(false)}
              onSaved={(saved) => {
                setItem({ ...item, ...saved });
                setEditing(false);
                toast.success('Titel gespeichert.');
              }}
            />
          }
          actions={
            <>
              <DangerAction
                kind="delete"
                confirm={{
                  title: `${documentNoun(item)} löschen?`,
                  description: `Das ${documentNoun(item)} „${item.title}“ wird samt Datei endgültig aus der Akte${item.released ? ' und dem Patientenportal' : ''} gelöscht.`,
                }}
                onConfirm={async () => {
                  try {
                    await api(`/api/patients/${id}/documents/${item.id}`, { method: 'DELETE' });
                    toast.success(`${documentNoun(item)} gelöscht.`);
                    void navigate(trail.back);
                  } catch (caught: unknown) {
                    setError(
                      caught instanceof ApiError
                        ? caught.message
                        : `Das ${documentNoun(item)} wurde nicht gelöscht.`,
                    );
                  }
                }}
              />
              <button
                type="button"
                className="button ghost"
                onClick={() =>
                  void downloadPortalFile(
                    `/api/patients/${id}/documents/${item.id}/file`,
                    item.fileName,
                  ).catch((caught: unknown) =>
                    setError(
                      caught instanceof ApiError
                        ? caught.message
                        : 'Die Datei ist nicht erreichbar.',
                    ),
                  )
                }
              >
                Herunterladen
              </button>
            </>
          }
        >
          <dl className="facts columns">
            <Fact label="Art">{documentKindText(item)}</Fact>
            <Fact label="Datum">{formatGermanTimestamp(item.createdAt)}</Fact>
            <Fact label="Vorlage">{item.templateName ?? '—'}</Fact>
          </dl>
          <DocumentViewer
            key={item.title}
            fileUrl={`/api/patients/${id}/documents/${item.id}/file?inline=1`}
            mimeType={item.mimeType}
            title={item.title}
          />
        </RecordPanel>
      ) : null}
    </section>
  );
}

function TitleForm({
  path,
  initial,
  onSaved,
  onCancel,
}: {
  path: string;
  initial: string;
  onSaved: (saved: PatientDocumentItem) => void;
  onCancel: () => void;
}) {
  const [title, setTitle] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const guard = useFormGuard({ title }, (saved) => setTitle(saved.title));

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const next = title.trim();
    if (!next) {
      setError('Der Titel fehlt.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const saved = await api<PatientDocumentItem>(path, {
        method: 'PATCH',
        body: JSON.stringify({ title: next }),
      });
      guard.markSaved();
      onSaved(saved);
    } catch (caught: unknown) {
      setError(caught instanceof ApiError ? caught.message : 'Der Titel wurde nicht gespeichert.');
      setSaving(false);
    }
  }

  return (
    <ValidatedForm className="stack" onSubmit={onSubmit}>
      {error ? <p className="banner error">{error}</p> : null}
      <div className="form-grid flat">
        <label className="span-2">
          <FieldLabel>Titel</FieldLabel>
          <input
            value={title}
            maxLength={200}
            required
            onChange={(event) => setTitle(event.target.value)}
          />
        </label>
      </div>
      <FormActions
        mode="edit"
        saving={saving}
        dirty={title.trim() !== initial}
        onCancel={() => void guard.cancel(onCancel)}
      />
    </ValidatedForm>
  );
}
