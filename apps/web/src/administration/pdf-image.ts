import type { PDFDocumentProxy } from 'pdfjs-dist';
import { sessionFetch } from '../api';

/** Lange Kante in Pixeln, damit das Bild auch vergrößert scharf bleibt. */
const PREVIEW_EDGE = 2400;
const THUMB_EDGE = 480;

async function withPdf<T>(data: ArrayBuffer, use: (pdf: PDFDocumentProxy) => Promise<T>) {
  const pdfjs = await import('pdfjs-dist');
  const worker = await import('pdfjs-dist/build/pdf.worker.min.mjs?url');
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  const loading = pdfjs.getDocument({ data: new Uint8Array(data) });
  try {
    return await use(await loading.promise);
  } finally {
    await loading.destroy();
  }
}

async function renderPage(pdf: PDFDocumentProxy, number: number, edge: number): Promise<string> {
  const page = await pdf.getPage(number);
  // Die PDF-Erzeugung übernimmt die Seite ohne Drehung.
  const base = page.getViewport({ scale: 1, rotation: 0 });
  const viewport = page.getViewport({
    scale: edge / Math.max(base.width, base.height),
    rotation: 0,
  });
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(viewport.width));
  canvas.height = Math.max(1, Math.round(viewport.height));
  const context = canvas.getContext('2d');
  if (!context) throw new Error('canvas');
  await page.render({ canvas, canvasContext: context, viewport }).promise;
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('canvas');
  return URL.createObjectURL(blob);
}

const cache = new Map<string, Promise<string>>();

/** Erste Seite eines hinterlegten PDFs als Bild. Vorschau und Vergrößerung teilen es. */
export function letterheadImage(url: string): Promise<string> {
  const known = cache.get(url);
  if (known) return known;
  const created = (async () => {
    const response = await sessionFetch(url);
    if (!response.ok) throw new Error('pdf');
    return withPdf(await response.arrayBuffer(), (pdf) => renderPage(pdf, 1, PREVIEW_EDGE));
  })();
  cache.set(url, created);
  created.catch(() => cache.delete(url));
  if (cache.size > 6) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) {
      void cache.get(oldest)?.then((image) => URL.revokeObjectURL(image));
      cache.delete(oldest);
    }
  }
  return created;
}

export type PdfInspection = { pages: number; thumbs: [string, string] };

/**
 * Prüft eine gewählte Datei. Liefert nur für mehrseitige PDFs ein Ergebnis.
 * Alles andere geht direkt an den Server, der Fehler verständlich meldet.
 */
export async function inspectLetterhead(file: File): Promise<PdfInspection | null> {
  try {
    const head = new TextDecoder('latin1').decode(await file.slice(0, 5).arrayBuffer());
    if (head !== '%PDF-') return null;
    return await withPdf(await file.arrayBuffer(), async (pdf) => {
      if (pdf.numPages < 2) return null;
      const first = await renderPage(pdf, 1, THUMB_EDGE);
      const second = await renderPage(pdf, 2, THUMB_EDGE);
      return { pages: pdf.numPages, thumbs: [first, second] as [string, string] };
    });
  } catch {
    return null;
  }
}
