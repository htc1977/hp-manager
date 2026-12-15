import { sep } from 'node:path';
import { DOCUMENT_MAX_BYTES, DOCUMENT_TITLE_MAX } from '@hp/shared';

export const DOCUMENT_TYPE_INVALID = 'Die Datei muss ein PDF, PNG oder JPEG sein.';
export const DOCUMENT_TOO_LARGE = 'Die Datei ist zu groß. Erlaubt sind 15 MiB.';
export const DOCUMENT_MISSING = 'Die Datei fehlt.';

export type DocumentKind = {
  mime: string;
  extension: string;
};

export function documentTitleError(title: string): string | null {
  const value = title.trim();
  if (value.length === 0) return 'Der Titel fehlt.';
  if (value.length > DOCUMENT_TITLE_MAX) return 'Der Titel ist zu lang.';
  return null;
}

export function detectDocument(bytes: Buffer): DocumentKind | null {
  if (bytes.length >= 4 && bytes.subarray(0, 4).toString('latin1') === '%PDF') {
    return { mime: 'application/pdf', extension: '.pdf' };
  }
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47
  ) {
    return { mime: 'image/png', extension: '.png' };
  }
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { mime: 'image/jpeg', extension: '.jpg' };
  }
  return null;
}

export function documentBytesError(bytes: Buffer): string | null {
  if (bytes.length === 0) return DOCUMENT_MISSING;
  if (bytes.length > DOCUMENT_MAX_BYTES) return DOCUMENT_TOO_LARGE;
  if (!detectDocument(bytes)) return DOCUMENT_TYPE_INVALID;
  return null;
}

/** Anzeigename für den Download. Steuerzeichen fallen weg. */
export function downloadFileName(name: string): string {
  const cleaned = name.replace(/[\r\n"]/g, '').trim();
  return cleaned.length > 0 ? cleaned.slice(0, 180) : 'dokument';
}

export function attachmentDisposition(fileName: string): string {
  const name = downloadFileName(fileName);
  const ascii = name.replace(/[^\x20-\x7E]/g, '_') || 'dokument';
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(name)}`;
}

/** True, wenn die Datei im Dokumentenverzeichnis liegt. */
export function pathInside(root: string, target: string): boolean {
  const base = root.endsWith(sep) ? root : `${root}${sep}`;
  return target === root || target.startsWith(base);
}
