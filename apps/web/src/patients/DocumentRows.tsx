import {
  documentCanPreview,
  documentTemplateKindLabel,
  type PatientDocumentItem,
} from '@hp/shared';
import { Link } from 'react-router';
import { ApiError, api } from '../api';
import { useConfirm } from '../components/confirm-dialog';
import { Switch } from '../components/switch';
import { DocumentThumb } from '../documents/DocumentThumb';
import { downloadPortalFile } from '../portal/download';
import { formatGermanTimestamp } from './format';

export function DocumentRows({
  patientId,
  items,
  onReleased,
  onRemoved,
  onError,
}: {
  patientId: number;
  items: PatientDocumentItem[];
  onReleased: (item: PatientDocumentItem) => void;
  onRemoved: (id: number) => void;
  onError: (message: string | null) => void;
}) {
  const confirm = useConfirm();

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
    const accepted = await confirm({
      title: 'Dokument entfernen',
      description: `„${item.title}“ wird gelöscht.`,
      confirmLabel: 'Entfernen',
    });
    if (!accepted) return;
    onError(null);
    try {
      await api(`/api/patients/${patientId}/documents/${item.id}`, { method: 'DELETE' });
      onRemoved(item.id);
    } catch (caught: unknown) {
      onError(caught instanceof ApiError ? caught.message : 'Das Dokument wurde nicht entfernt.');
    }
  }

  if (items.length === 0) return null;

  return (
    <ul className="portal-list">
      {items.map((item) => (
        <li key={item.id} className="portal-card document-card">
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
          <div>
            <strong>{item.title}</strong>
            {item.kind ? (
              <span className="pill">{documentTemplateKindLabel(item.kind)}</span>
            ) : null}
            <span className="muted">{formatGermanTimestamp(item.createdAt)}</span>
            {item.templateName ? <span className="muted">Vorlage {item.templateName}</span> : null}
          </div>
          <div className="switch-field">
            <Switch
              checked={item.released}
              label={`${item.title} im Portal freigeben`}
              onChange={(next) => void setReleased(item, next)}
            />
            <span>Im Portal</span>
          </div>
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
          <button type="button" className="button ghost" onClick={() => void remove(item)}>
            Entfernen
          </button>
        </li>
      ))}
    </ul>
  );
}
