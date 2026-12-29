import { useEffect, useState } from 'react';
import type { PatientDocumentItem } from '@hp/shared';
import { Link, useParams } from 'react-router';
import { ApiError, api } from '../api';
import { BackButton } from '../components/back-button';
import { DocumentViewer } from '../documents/DocumentViewer';
import { downloadPortalFile } from '../portal/download';

export function DocumentViewPage() {
  const { id, documentId } = useParams();
  const [item, setItem] = useState<PatientDocumentItem | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    api<PatientDocumentItem[]>(`/api/patients/${id}/documents`, { signal: controller.signal })
      .then((rows) => {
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
      <header className="page-head">
        <div className="page-title">
          <BackButton fallback={`/patienten/${id}`} />
          <div>
            <p className="crumb">
              <Link to={`/patienten/${id}`}>Patient</Link>
            </p>
            <h1>{item?.title ?? 'Dokument'}</h1>
          </div>
        </div>
        {item ? (
          <button
            type="button"
            className="button ghost"
            onClick={() =>
              void downloadPortalFile(
                `/api/patients/${id}/documents/${item.id}/file`,
                item.fileName,
              ).catch((caught: unknown) =>
                setError(
                  caught instanceof ApiError ? caught.message : 'Die Datei ist nicht erreichbar.',
                ),
              )
            }
          >
            Herunterladen
          </button>
        ) : null}
      </header>
      {error ? <p className="banner error">{error}</p> : null}
      {!item && !error ? <p className="muted">Dokument wird geladen …</p> : null}
      {item ? (
        <DocumentViewer
          fileUrl={`/api/patients/${id}/documents/${item.id}/file?inline=1`}
          mimeType={item.mimeType}
          title={item.title}
        />
      ) : null}
    </section>
  );
}
