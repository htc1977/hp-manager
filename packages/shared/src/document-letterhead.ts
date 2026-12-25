import type { DocumentTemplateKind } from './documents';
import type { LetterheadKind } from './invoice-layout';

export const DOCUMENT_PAGE_SIZES = [
  { key: 'a4', label: 'DIN A4', widthMm: 210, heightMm: 297 },
  { key: 'a5', label: 'DIN A5', widthMm: 148, heightMm: 210 },
  { key: 'a6', label: 'DIN A6', widthMm: 105, heightMm: 148 },
  { key: 'letter', label: 'Letter', widthMm: 215.9, heightMm: 279.4 },
  { key: 'custom', label: 'Eigene Größe', widthMm: 0, heightMm: 0 },
] as const;

export type DocumentPageSize = (typeof DOCUMENT_PAGE_SIZES)[number]['key'];

export const DOCUMENT_LETTER_PAGE_SIZES = ['a4', 'a5', 'letter'] as const;
export const DOCUMENT_PRESCRIPTION_PAGE_SIZES = ['a5', 'a6', 'custom'] as const;

export const DOCUMENT_CUSTOM_SIZE_MIN_MM = 50;
export const DOCUMENT_CUSTOM_SIZE_MAX_MM = 420;

export type DocumentLetterheadLayout = {
  kind: DocumentTemplateKind;
  pageSize: DocumentPageSize;
  customWidthMm: number | null;
  customHeightMm: number | null;
};

export type DocumentLetterheadKindView = DocumentLetterheadLayout & {
  letterheadFirst: LetterheadKind | null;
  letterheadFollow: LetterheadKind | null;
  letterheadFirstVersion: string | null;
  letterheadFollowVersion: string | null;
};

export type DocumentLetterheadView = {
  kinds: DocumentLetterheadKindView[];
};

export function isDocumentPageSize(value: string): value is DocumentPageSize {
  return DOCUMENT_PAGE_SIZES.some((entry) => entry.key === value);
}

export function documentPageSizeLabel(key: string): string {
  return DOCUMENT_PAGE_SIZES.find((entry) => entry.key === key)?.label ?? key;
}

export function allowedDocumentPageSizes(kind: DocumentTemplateKind): readonly DocumentPageSize[] {
  return kind === 'prescription' ? DOCUMENT_PRESCRIPTION_PAGE_SIZES : DOCUMENT_LETTER_PAGE_SIZES;
}

export function defaultDocumentPageSize(kind: DocumentTemplateKind): DocumentPageSize {
  return kind === 'prescription' ? 'a5' : 'a4';
}

export function defaultDocumentLetterhead(kind: DocumentTemplateKind): DocumentLetterheadLayout {
  return {
    kind,
    pageSize: defaultDocumentPageSize(kind),
    customWidthMm: null,
    customHeightMm: null,
  };
}

export function documentPageSizeMm(layout: {
  pageSize: DocumentPageSize | string;
  customWidthMm?: number | null;
  customHeightMm?: number | null;
}): { widthMm: number; heightMm: number } {
  if (layout.pageSize === 'custom') {
    const widthMm = layout.customWidthMm ?? 0;
    const heightMm = layout.customHeightMm ?? 0;
    return { widthMm, heightMm };
  }
  const found = DOCUMENT_PAGE_SIZES.find((entry) => entry.key === layout.pageSize);
  if (found && found.key !== 'custom') {
    return { widthMm: found.widthMm, heightMm: found.heightMm };
  }
  return { widthMm: 210, heightMm: 297 };
}

export function documentLetterheadError(layout: DocumentLetterheadLayout): string | null {
  if (!allowedDocumentPageSizes(layout.kind).includes(layout.pageSize)) {
    return 'Die Formatgröße ist für diese Art ungültig.';
  }
  if (layout.pageSize !== 'custom') return null;
  const width = layout.customWidthMm;
  const height = layout.customHeightMm;
  if (width == null || height == null || !Number.isFinite(width) || !Number.isFinite(height)) {
    return 'Höhe und Breite der eigenen Größe sind erforderlich.';
  }
  const roundedWidth = Math.round(width * 100) / 100;
  const roundedHeight = Math.round(height * 100) / 100;
  if (
    roundedWidth < DOCUMENT_CUSTOM_SIZE_MIN_MM ||
    roundedWidth > DOCUMENT_CUSTOM_SIZE_MAX_MM ||
    roundedHeight < DOCUMENT_CUSTOM_SIZE_MIN_MM ||
    roundedHeight > DOCUMENT_CUSTOM_SIZE_MAX_MM
  ) {
    return `Höhe und Breite liegen zwischen ${DOCUMENT_CUSTOM_SIZE_MIN_MM} und ${DOCUMENT_CUSTOM_SIZE_MAX_MM} mm.`;
  }
  return null;
}

export function roundDocumentLetterhead(
  layout: DocumentLetterheadLayout,
): DocumentLetterheadLayout {
  const round = (value: number) => Math.round(value * 100) / 100;
  if (layout.pageSize !== 'custom') {
    return {
      kind: layout.kind,
      pageSize: layout.pageSize,
      customWidthMm: null,
      customHeightMm: null,
    };
  }
  return {
    kind: layout.kind,
    pageSize: 'custom',
    customWidthMm: layout.customWidthMm == null ? null : round(layout.customWidthMm),
    customHeightMm: layout.customHeightMm == null ? null : round(layout.customHeightMm),
  };
}
