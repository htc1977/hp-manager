import { useEffect, useState } from 'react';
import { documentCanPreview } from '@hp/shared';
import { ApiError, sessionFetch } from '../api';
import { SessionMarkdown } from '../sessions/SessionMarkdown';
import { pdfEmbedUrl } from './pdf-embed';

export function DocumentViewer({
  fileUrl,
  mimeType,
  title,
}: {
  fileUrl: string;
  mimeType: string;
  title: string;
}) {
  const [error, setError] = useState<string | null>(null);
  const [text, setText] = useState<string | null>(null);
  const [objectUrl, setObjectUrl] = useState<string | null>(null);
  const mime = mimeType.split(';')[0]?.trim().toLowerCase() ?? '';

  useEffect(() => {
    if (!documentCanPreview(mimeType)) return;
    const controller = new AbortController();
    let created: string | null = null;
    setError(null);
    setText(null);
    setObjectUrl(null);
    sessionFetch(fileUrl, { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) {
          throw new ApiError(response.status, 'Das Dokument ist nicht erreichbar.');
        }
        if (mime === 'text/plain' || mime === 'text/markdown') {
          setText(await response.text());
          return;
        }
        if (mime === 'application/pdf') {
          // Die direkte Adresse behält den Dateinamen vom Server. Der Abruf davor meldet Fehler.
          await response.body?.cancel();
          if (!controller.signal.aborted) setObjectUrl(pdfEmbedUrl(fileUrl));
          return;
        }
        const blob = await response.blob();
        created = URL.createObjectURL(blob);
        setObjectUrl(created);
      })
      .catch((caught: unknown) => {
        if (caught instanceof DOMException && caught.name === 'AbortError') return;
        setError(
          caught instanceof ApiError ? caught.message : 'Das Dokument ist nicht erreichbar.',
        );
      });
    return () => {
      controller.abort();
      if (created) URL.revokeObjectURL(created);
    };
  }, [fileUrl, mime, mimeType]);

  if (!documentCanPreview(mimeType)) {
    return <p className="muted">Diese Datei lässt sich nur herunterladen.</p>;
  }
  if (error) return <p className="banner error">{error}</p>;
  if (mime === 'text/markdown') {
    if (text === null) return <p className="muted">Dokument wird geladen …</p>;
    return <SessionMarkdown content={text} />;
  }
  if (mime === 'text/plain') {
    if (text === null) return <p className="muted">Dokument wird geladen …</p>;
    return <pre className="document-text">{text}</pre>;
  }
  if (!objectUrl) return <p className="muted">Dokument wird geladen …</p>;
  if (mime === 'image/png' || mime === 'image/jpeg') {
    return <img className="document-image" src={objectUrl} alt={title} />;
  }
  return <iframe className="document-frame" title={title} src={objectUrl} />;
}
