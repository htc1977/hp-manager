import { useEffect, useRef, useState } from 'react';
import { documentCanPreview } from '@hp/shared';

const THUMB_WIDTH = 88;

export function DocumentThumb({
  fileUrl,
  mimeType,
  title,
}: {
  fileUrl: string;
  mimeType: string;
  title: string;
}) {
  const mime = mimeType.split(';')[0]?.trim().toLowerCase() ?? '';
  if (!documentCanPreview(mimeType)) {
    return (
      <span className="document-thumb is-fallback" aria-hidden="true">
        Datei
      </span>
    );
  }
  if (mime === 'image/png' || mime === 'image/jpeg') {
    return <ImageThumb fileUrl={fileUrl} title={title} />;
  }
  if (mime === 'application/pdf') {
    return <PdfThumb fileUrl={fileUrl} title={title} />;
  }
  return <TextThumb fileUrl={fileUrl} markdown={mime === 'text/markdown'} />;
}

function ImageThumb({ fileUrl, title }: { fileUrl: string; title: string }) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    let created: string | null = null;
    fetch(fileUrl, { credentials: 'include', signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) return;
        created = URL.createObjectURL(await response.blob());
        setSrc(created);
      })
      .catch(() => undefined);
    return () => {
      controller.abort();
      if (created) URL.revokeObjectURL(created);
    };
  }, [fileUrl]);
  if (!src) {
    return (
      <span className="document-thumb is-fallback" aria-hidden="true">
        Bild
      </span>
    );
  }
  return <img className="document-thumb" src={src} alt="" title={title} />;
}

function PdfThumb({ fileUrl, title }: { fileUrl: string; title: string }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const controller = new AbortController();
    let cancelled = false;
    setReady(false);
    setFailed(false);
    void renderPdfThumb(fileUrl, canvas, controller.signal)
      .then(() => {
        if (!cancelled) setReady(true);
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [fileUrl]);

  if (failed) {
    return (
      <span className="document-thumb is-fallback" aria-hidden="true">
        PDF
      </span>
    );
  }
  return (
    <canvas
      ref={canvasRef}
      className={ready ? 'document-thumb' : 'document-thumb is-fallback'}
      aria-label={title}
    />
  );
}

function TextThumb({ fileUrl, markdown }: { fileUrl: string; markdown: boolean }) {
  const [excerpt, setExcerpt] = useState<string | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    fetch(fileUrl, { credentials: 'include', signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) return;
        const text = (await response.text()).replace(/\s+/g, ' ').trim();
        setExcerpt(text.slice(0, 90) || (markdown ? 'Markdown' : 'Text'));
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, [fileUrl, markdown]);
  return (
    <span className="document-thumb is-text" aria-hidden="true">
      {excerpt ?? (markdown ? 'MD' : 'TXT')}
    </span>
  );
}

async function renderPdfThumb(
  fileUrl: string,
  canvas: HTMLCanvasElement,
  signal: AbortSignal,
): Promise<void> {
  const pdfjs = await import('pdfjs-dist');
  const worker = await import('pdfjs-dist/build/pdf.worker.min.mjs?url');
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  const response = await fetch(fileUrl, { credentials: 'include', signal });
  if (!response.ok) throw new Error('pdf');
  const data = new Uint8Array(await response.arrayBuffer());
  const loading = pdfjs.getDocument({ data });
  const document = await loading.promise;
  try {
    const page = await document.getPage(1);
    const base = page.getViewport({ scale: 1 });
    const viewport = page.getViewport({ scale: THUMB_WIDTH / base.width });
    canvas.width = Math.max(1, Math.round(viewport.width));
    canvas.height = Math.max(1, Math.round(viewport.height));
    const context = canvas.getContext('2d');
    if (!context) throw new Error('canvas');
    await page.render({ canvas, canvasContext: context, viewport }).promise;
  } finally {
    await loading.destroy();
  }
}
