import { useState } from 'react';
import {
  documentCanPreview,
  documentTemplateKindLabel,
  type PatientDocumentItem,
} from '@hp/shared';
import { Link } from 'react-router';
import { ApiError, api } from '../api';
import { DangerAction } from '../components/danger-action';
import { Switch } from '../components/switch';
import { useUnsavedChanges } from '../components/unsaved-changes';
import { DocumentThumb } from '../documents/DocumentThumb';
import { downloadPortalFile } from '../portal/download';
import { formatGermanTimestamp } from './format';
import { FieldLabel, ValidatedForm } from '../components/validated-form';

const nounOf = (item: PatientDocumentItem) =>
  item.kind === 'prescription' ? 'Rezept' : 'Dokument';

export function DocumentRows({
  patientId,
  items,
  onReleased,
  onTitled,
  onRemoved,
  onError,
}: {
  patientId: number;
  items: PatientDocumentItem[];
  onReleased: (item: PatientDocumentItem) => void;
  onTitled?: (item: PatientDocumentItem) => void;
  onRemoved: (id: number) => void;
  onError: (message: string | null) => void;
}) {
  async function setReleased(item: PatientDocumentItem, released: boolean) {
    onError(null);
    try {
      const saved = await api<PatientDocumentItem>(
        `/api/patients/${patientId}/documents/${item.id}`,
        { method: 'PATCH', body: JSON.stringify({ released }) },
      );
      onReleased(saved);
    } catch (caught: unknown) {
      onError(
        caught instanceof ApiError ? caught.message : 'Die Freigabe wurde nicht gespeichert.',
      );
    }
  }

  async function remove(item: PatientDocumentItem) {
    onError(null);
    try {
      await api(`/api/patients/${patientId}/documents/${item.id}`, { method: 'DELETE' });
      onRemoved(item.id);
    } catch (caught: unknown) {
      onError(
        caught instanceof ApiError ? caught.message : `Das ${nounOf(item)} wurde nicht gelöscht.`,
      );
    }
  }

  if (items.length === 0) return null;

  return (
    <ul className="portal-list">
      {items.map((item) => (
        <DocumentCard
          key={item.id}
          patientId={patientId}
          item={item}
          onReleased={onReleased}
          onTitled={onTitled}
          onRemove={() => void remove(item)}
          onReleasedChange={(released) => void setReleased(item, released)}
          onError={onError}
        />
      ))}
    </ul>
  );
}

function DocumentCard({
  patientId,
  item,
  onTitled,
  onRemove,
  onReleasedChange,
  onError,
}: {
  patientId: number;
  item: PatientDocumentItem;
  onReleased: (item: PatientDocumentItem) => void;
  onTitled?: (item: PatientDocumentItem) => void;
  onRemove: () => void;
  onReleasedChange: (released: boolean) => void;
  onError: (message: string | null) => void;
}) {
  const [title, setTitle] = useState(item.title);
  const [saving, setSaving] = useState(false);
  const changed = title.trim() !== item.title;
  useUnsavedChanges(changed);

  async function saveTitle() {
    const next = title.trim();
    if (!next) {
      onError('Der Titel fehlt.');
      return;
    }
    if (!changed) return;
    setSaving(true);
    onError(null);
    try {
      const saved = await api<PatientDocumentItem>(
        `/api/patients/${patientId}/documents/${item.id}`,
        { method: 'PATCH', body: JSON.stringify({ title: next }) },
      );
      setTitle(saved.title);
      onTitled?.(saved);
    } catch (caught: unknown) {
      onError(caught instanceof ApiError ? caught.message : 'Der Titel wurde nicht gespeichert.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <li className="portal-card document-card">
      {documentCanPreview(item.mimeType) ? (
        <Link
          className="document-thumb-link"
          to={`/patienten/${patientId}/dokumente/${item.id}`}
          aria-label={`${item.title} anzeigen`}
        >
          <DocumentThumb
            fileUrl={`/api/patients/${patientId}/documents/${item.id}/file?inline=1`}
            mimeType={item.mimeType}
            title={item.title}
          />
        </Link>
      ) : (
        <DocumentThumb
          fileUrl={`/api/patients/${patientId}/documents/${item.id}/file?inline=1`}
          mimeType={item.mimeType}
          title={item.title}
        />
      )}
      <div className="document-meta">
        <ValidatedForm
          className="document-title"
          onSubmit={(event) => {
            event.preventDefault();
            void saveTitle();
          }}
        >
          <label>
            <FieldLabel>Titel</FieldLabel>
            <input
              value={title}
              maxLength={200}
              disabled={saving}
              onChange={(event) => setTitle(event.target.value)}
            />
          </label>
          {changed ? (
            <button type="submit" className="button" disabled={saving}>
              {saving ? 'Speichert …' : 'Speichern'}
            </button>
          ) : null}
        </ValidatedForm>
        {item.kind ? (
          <span className="pill document-kind">{documentTemplateKindLabel(item.kind)}</span>
        ) : null}
        <span className="muted">{formatGermanTimestamp(item.createdAt)}</span>
        {item.templateName ? <span className="muted">Vorlage {item.templateName}</span> : null}
      </div>
      <div className="switch-field">
        <Switch
          checked={item.released}
          label={`${item.title} im Portal freigeben`}
          onChange={onReleasedChange}
        />
        <span>Im Portal</span>
      </div>
      <div className="document-actions">
        {documentCanPreview(item.mimeType) ? (
          <Link className="button ghost" to={`/patienten/${patientId}/dokumente/${item.id}`}>
            Anzeigen
          </Link>
        ) : null}
        <button
          type="button"
          className="button ghost"
          onClick={() =>
            void downloadPortalFile(
              `/api/patients/${patientId}/documents/${item.id}/file`,
              item.fileName,
            ).catch((caught: unknown) =>
              onError(
                caught instanceof ApiError ? caught.message : 'Die Datei ist nicht erreichbar.',
              ),
            )
          }
        >
          Herunterladen
        </button>
        <DangerAction
          kind="delete"
          iconFor={item.title}
          confirm={{
            title: `${nounOf(item)} löschen?`,
            description: `Das ${nounOf(item)} „${item.title}“ wird samt Datei endgültig aus der Akte${item.released ? ' und dem Patientenportal' : ''} gelöscht.`,
          }}
          onConfirm={onRemove}
        />
      </div>
    </li>
  );
}
