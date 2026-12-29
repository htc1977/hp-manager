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

export type DocumentSpacing = {
  contentTopFirstMm: number;
  contentTopFollowMm: number;
  bottomGapFirstMm: number;
  bottomGapFollowMm: number;
  marginLeftMm: number;
  marginRightMm: number;
};

export type DocumentLetterheadLayout = {
  kind: DocumentTemplateKind;
  pageSize: DocumentPageSize;
  customWidthMm: number | null;
  customHeightMm: number | null;
} & DocumentSpacing;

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

/** Bisherige feste Abstände der Dokument-PDF, abhängig vom Format. */
export function defaultDocumentSpacing(page: {
  widthMm: number;
  heightMm: number;
}): DocumentSpacing {
  const marginMm = roundMm(Math.max(ptToMm(28), Math.min(18, page.widthMm * 0.08)));
  return {
    contentTopFirstMm: roundMm(Math.max(marginMm, Math.min(48, page.heightMm * 0.18))),
    contentTopFollowMm: roundMm(Math.max(marginMm, Math.min(36, page.heightMm * 0.14))),
    bottomGapFirstMm: marginMm,
    bottomGapFollowMm: marginMm,
    marginLeftMm: marginMm,
    marginRightMm: marginMm,
  };
}

export function defaultDocumentLetterhead(kind: DocumentTemplateKind): DocumentLetterheadLayout {
  const pageSize = defaultDocumentPageSize(kind);
  const layout = {
    kind,
    pageSize,
    customWidthMm: null,
    customHeightMm: null,
  };
  return { ...layout, ...defaultDocumentSpacing(documentPageSizeMm(layout)) };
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
  if (layout.pageSize === 'custom') {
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
  }
  return documentSpacingError(layout);
}

export function documentSpacingError(layout: DocumentLetterheadLayout): string | null {
  const page = documentPageSizeMm(layout);
  if (page.widthMm <= 0 || page.heightMm <= 0) return null;
  const fields: Array<[string, number, number, number]> = [
    ['Inhaltsbeginn, erste Seite', layout.contentTopFirstMm, 8, page.heightMm - 20],
    ['Inhaltsbeginn, Folgeseiten', layout.contentTopFollowMm, 8, page.heightMm - 20],
    ['Abstand zum Seitenende, erste Seite', layout.bottomGapFirstMm, 8, 80],
    ['Abstand zum Seitenende, Folgeseiten', layout.bottomGapFollowMm, 8, 80],
    ['Rand links', layout.marginLeftMm, 8, Math.min(40, page.widthMm / 3)],
    ['Rand rechts', layout.marginRightMm, 8, Math.min(40, page.widthMm / 3)],
  ];
  for (const [label, value, min, max] of fields) {
    if (!Number.isFinite(value)) return `${label} ist keine Zahl.`;
    const rounded = roundMm(value);
    if (rounded < min || rounded > max) {
      return `${label} liegt außerhalb von ${min} bis ${max} mm.`;
    }
  }
  if (layout.marginLeftMm + layout.marginRightMm > page.widthMm - 40) {
    return 'Für den Inhalt bleibt zu wenig Platz in der Breite.';
  }
  if (
    layout.contentTopFirstMm + layout.bottomGapFirstMm > page.heightMm - 30 ||
    layout.contentTopFollowMm + layout.bottomGapFollowMm > page.heightMm - 30
  ) {
    return 'Für den Inhalt bleibt zu wenig Platz auf der Seite.';
  }
  return null;
}

export function roundDocumentLetterhead(
  layout: DocumentLetterheadLayout,
): DocumentLetterheadLayout {
  const spacing = {
    contentTopFirstMm: roundMm(layout.contentTopFirstMm),
    contentTopFollowMm: roundMm(layout.contentTopFollowMm),
    bottomGapFirstMm: roundMm(layout.bottomGapFirstMm),
    bottomGapFollowMm: roundMm(layout.bottomGapFollowMm),
    marginLeftMm: roundMm(layout.marginLeftMm),
    marginRightMm: roundMm(layout.marginRightMm),
  };
  if (layout.pageSize !== 'custom') {
    return {
      kind: layout.kind,
      pageSize: layout.pageSize,
      customWidthMm: null,
      customHeightMm: null,
      ...spacing,
    };
  }
  return {
    kind: layout.kind,
    pageSize: 'custom',
    customWidthMm: layout.customWidthMm == null ? null : roundMm(layout.customWidthMm),
    customHeightMm: layout.customHeightMm == null ? null : roundMm(layout.customHeightMm),
    ...spacing,
  };
}

export function spacingOf(
  layout: Partial<DocumentSpacing> | null | undefined,
  page: { widthMm: number; heightMm: number },
): DocumentSpacing {
  const fallback = defaultDocumentSpacing(page);
  if (!layout) return fallback;
  return {
    contentTopFirstMm: finiteOr(layout.contentTopFirstMm, fallback.contentTopFirstMm),
    contentTopFollowMm: finiteOr(layout.contentTopFollowMm, fallback.contentTopFollowMm),
    bottomGapFirstMm: finiteOr(layout.bottomGapFirstMm, fallback.bottomGapFirstMm),
    bottomGapFollowMm: finiteOr(layout.bottomGapFollowMm, fallback.bottomGapFollowMm),
    marginLeftMm: finiteOr(layout.marginLeftMm, fallback.marginLeftMm),
    marginRightMm: finiteOr(layout.marginRightMm, fallback.marginRightMm),
  };
}

function roundMm(value: number): number {
  return Math.round(value * 100) / 100;
}

function ptToMm(points: number): number {
  return (points * 25.4) / 72;
}

function finiteOr(value: number | undefined, fallback: number): number {
  return value != null && Number.isFinite(value) ? value : fallback;
}
