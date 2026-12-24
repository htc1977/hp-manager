import { useEffect, useState } from 'react';
import type { PortalDocument } from '@hp/shared';
import { Link, useParams } from 'react-router';
import { ApiError, api } from '../api';
import { DocumentViewer } from '../documents/DocumentViewer';
import { downloadPortalFile } from './download';

export function PortalDocumentPage() {
  const { id } = useParams();
  const [item, setItem] = useState<PortalDocument | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    api<PortalDocument[]>('/api/portal/documents', { signal: controller.signal })
      .then((rows) => {
        const found = rows.find((row) => String(row.id) === id) ?? null;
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
  }, [id]);

  return (
    <section>
      <p className="crumb">
        <Link to="/portal#dokumente">Dokumente</Link>
      </p>
      <header className="page-head">
        <h2>{item?.title ?? 'Dokument'}</h2>
        {item ? (
          <button
            type="button"
            className="button ghost"
            onClick={() =>
              void downloadPortalFile(`/api/portal/documents/${item.id}/file`, item.fileName).catch(
                (caught: unknown) =>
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
          fileUrl={`/api/portal/documents/${item.id}/file?inline=1`}
          mimeType={item.mimeType}
          title={item.title}
        />
      ) : null}
    </section>
  );
}
