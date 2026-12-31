import { documentTemplateKindLabel, type PatientDocumentItem } from '@hp/shared';
import { Download } from 'lucide-react';
import { ApiError, api } from '../api';
import { DangerAction } from '../components/danger-action';
import { IconAction } from '../components/icon-action';
import { LinkRow } from '../components/list-controls';
import { OriginLink } from '../components/origin';
import { ListTable, RowActions } from '../components/page-layout';
import { Switch } from '../components/switch';
import { downloadPortalFile } from '../portal/download';
import { formatGermanTimestamp } from './format';

export const documentNoun = (item: PatientDocumentItem) =>
  item.kind === 'prescription' ? 'Rezept' : 'Dokument';

export const documentKindText = (item: PatientDocumentItem) =>
  item.kind
    ? documentTemplateKindLabel(item.kind)
    : item.origin === 'upload'
      ? 'Upload'
      : 'Erzeugt';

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
        caught instanceof ApiError
          ? caught.message
          : `Das ${documentNoun(item)} wurde nicht gelöscht.`,
      );
    }
  }

  function download(item: PatientDocumentItem) {
    void downloadPortalFile(
      `/api/patients/${patientId}/documents/${item.id}/file`,
      item.fileName,
    ).catch((caught: unknown) =>
      onError(caught instanceof ApiError ? caught.message : 'Die Datei ist nicht erreichbar.'),
    );
  }

  if (items.length === 0) return null;

  return (
    <ListTable columns={['Titel', 'Art', 'Datum', 'Vorlage', 'Im Portal']}>
      {items.map((item) => {
        const to = `/patienten/${patientId}/dokumente/${item.id}`;
        return (
          <LinkRow key={item.id} to={to}>
            <td className="card-title">
              <OriginLink className="row-link" to={to}>
                {item.title}
              </OriginLink>
            </td>
            <td data-label="Art">
              {item.kind ? (
                <span className="pill document-kind">{documentKindText(item)}</span>
              ) : (
                documentKindText(item)
              )}
            </td>
            <td className="nowrap" data-label="Datum">
              {formatGermanTimestamp(item.createdAt)}
            </td>
            <td data-label="Vorlage">{item.templateName ?? '—'}</td>
            <td className="row-control" data-label="Im Portal">
              <span className={item.released ? 'pill good' : 'pill'}>
                {item.released ? 'Freigegeben' : 'Nicht freigegeben'}
              </span>
              <Switch
                checked={item.released}
                label={`${item.title} im Portal freigeben`}
                onChange={(released) => void setReleased(item, released)}
              />
            </td>
            <RowActions>
              <IconAction label={`${item.title} herunterladen`} onClick={() => download(item)}>
                <Download aria-hidden className="size-4" />
              </IconAction>
              <DangerAction
                kind="delete"
                iconFor={item.title}
                confirm={{
                  title: `${documentNoun(item)} löschen?`,
                  description: `Das ${documentNoun(item)} „${item.title}“ wird samt Datei endgültig aus der Akte${item.released ? ' und dem Patientenportal' : ''} gelöscht.`,
                }}
                onConfirm={() => remove(item)}
              />
            </RowActions>
          </LinkRow>
        );
      })}
    </ListTable>
  );
}
