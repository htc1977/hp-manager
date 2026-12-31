import { documentTemplateKindLabel, type DocumentTemplateKind } from './documents';
import {
  INVOICE_PAGE_SIZES,
  PAGE_HEIGHT_MM,
  PAGE_WIDTH_MM,
  defaultLayoutFor,
  withFollowBelowHeader,
  type InvoiceLayout,
  type LetterheadKind,
  type MeasureRange,
} from './invoice-layout';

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

export const DOCUMENT_RECIPIENT_BLOCKS = [
  { key: 'address', label: 'Adressfeld' },
  { key: 'patient', label: 'Patientenblock' },
  { key: 'none', label: 'Keiner' },
] as const;
export type DocumentRecipientBlock = (typeof DOCUMENT_RECIPIENT_BLOCKS)[number]['key'];

export const DOCUMENT_PAGE_NUMBER_MODES = [
  { key: 'off', label: 'Aus' },
  { key: 'multiple', label: 'Nur bei mehreren Seiten' },
  { key: 'always', label: 'Immer' },
] as const;
export type DocumentPageNumberMode = (typeof DOCUMENT_PAGE_NUMBER_MODES)[number]['key'];

export const DOCUMENT_SPACING_KEYS = [
  'contentTopFirstMm',
  'contentTopFollowMm',
  'bottomGapFirstMm',
  'bottomGapFollowMm',
  'marginLeftMm',
  'marginRightMm',
] as const;

export const DOCUMENT_BLOCK_KEYS = [
  'addressXMm',
  'addressYMm',
  'addressWidthMm',
  'addressHeightMm',
  'patientXMm',
  'patientYMm',
  'dateRightMm',
  'dateYMm',
  'pageNumberXMm',
  'pageNumberYMm',
] as const;

export type DocumentSpacing = Record<(typeof DOCUMENT_SPACING_KEYS)[number], number>;
export type DocumentBlockMeasures = Record<(typeof DOCUMENT_BLOCK_KEYS)[number], number>;

/** Welche Bausteine eine Dokumentart zeigt. */
export type DocumentBlockSwitches = {
  recipientBlock: DocumentRecipientBlock;
  dateEnabled: boolean;
  kindEnabled: boolean;
  pageNumberMode: DocumentPageNumberMode;
};

/** `dateRightMm` ist der Abstand vom rechten Seitenrand bis zur rechten Kante des Datums. */
export type DocumentBlocks = DocumentBlockSwitches & DocumentBlockMeasures;
export type DocumentLayout = DocumentSpacing & DocumentBlocks;

export type DocumentLetterheadLayout = {
  kind: DocumentTemplateKind;
  pageSize: DocumentPageSize;
  customWidthMm: number | null;
  customHeightMm: number | null;
} & DocumentLayout;

export type DocumentLetterheadKindView = DocumentLetterheadLayout & {
  letterheadFirst: LetterheadKind | null;
  letterheadFollow: LetterheadKind | null;
  letterheadFirstVersion: string | null;
  letterheadFollowVersion: string | null;
};

export type DocumentLetterheadView = {
  kinds: DocumentLetterheadKindView[];
};

type PageMm = { widthMm: number; heightMm: number };

export type DocumentBox = { xMm: number; yMm: number; widthMm: number; heightMm: number };

export function isDocumentPageSize(value: string): value is DocumentPageSize {
  return DOCUMENT_PAGE_SIZES.some((entry) => entry.key === value);
}

export function isDocumentRecipientBlock(value: unknown): value is DocumentRecipientBlock {
  return DOCUMENT_RECIPIENT_BLOCKS.some((entry) => entry.key === value);
}

export function isDocumentPageNumberMode(value: unknown): value is DocumentPageNumberMode {
  return DOCUMENT_PAGE_NUMBER_MODES.some((entry) => entry.key === value);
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

/** Schriftgrößen in Punkt und reservierte Flächen der Bausteine ohne eigene Größe. */
export type DocumentTypography = {
  bodyPt: number;
  bodyLineMm: number;
  titlePt: number;
  datePt: number;
  dateLineMm: number;
  pageNumberPt: number;
  pageNumberLineMm: number;
  patientWidthMm: number;
  dateWidthMm: number;
  kindWidthMm: number;
  pageNumberWidthMm: number;
  gapMm: number;
};

export function documentTypography(page: PageMm): DocumentTypography {
  const short = Math.min(page.widthMm, page.heightMm);
  if (page.widthMm >= 160 && page.heightMm >= 120) {
    return {
      bodyPt: 11,
      bodyLineMm: 4.8,
      titlePt: 14,
      datePt: 10,
      dateLineMm: 4.4,
      pageNumberPt: 8,
      pageNumberLineMm: 3.6,
      patientWidthMm: 70,
      dateWidthMm: 24,
      kindWidthMm: 32,
      pageNumberWidthMm: 24,
      gapMm: 7,
    };
  }
  if (short >= 120) {
    return {
      bodyPt: 10,
      bodyLineMm: 4.4,
      titlePt: 12,
      datePt: 9,
      dateLineMm: 4,
      pageNumberPt: 8,
      pageNumberLineMm: 3.6,
      patientWidthMm: 60,
      dateWidthMm: 22,
      kindWidthMm: 29,
      pageNumberWidthMm: 24,
      gapMm: 6,
    };
  }
  return {
    bodyPt: 8,
    bodyLineMm: 3.5,
    titlePt: 10,
    datePt: 8,
    dateLineMm: 3.5,
    pageNumberPt: 7,
    pageNumberLineMm: 3.2,
    patientWidthMm: roundMm(Math.min(45, Math.max(20, page.widthMm - 46))),
    dateWidthMm: 19,
    kindWidthMm: 26,
    pageNumberWidthMm: 21,
    gapMm: 4,
  };
}

export function defaultDocumentSwitches(kind: DocumentTemplateKind): DocumentBlockSwitches {
  const compact = kind === 'consent' || kind === 'prescription';
  return {
    recipientBlock: compact ? 'patient' : 'address',
    dateEnabled: true,
    kindEnabled: false,
    pageNumberMode: kind === 'prescription' ? 'off' : 'multiple',
  };
}

/** Bisherige feste Abstände der Dokument-PDF, abhängig vom Format. */
function legacySpacing(page: PageMm): DocumentSpacing {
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

/**
 * Brief: Folgeseiten beginnen unter einem üblichen Kontaktblock oben rechts,
 * der untere Rand lässt Fußblock und Seitenzahl frei. Andere Arten behalten
 * die bisherigen Abstände.
 */
function letterSpacing(page: PageMm, spacing: DocumentSpacing): DocumentSpacing {
  const minBottom =
    page.heightMm >= 250 ? 32 : page.heightMm >= 200 ? 26 : spacing.bottomGapFirstMm;
  return {
    ...spacing,
    contentTopFollowMm: Math.max(spacing.contentTopFollowMm, defaultHeadTopMm(page)),
    bottomGapFirstMm: Math.max(spacing.bottomGapFirstMm, minBottom),
    bottomGapFollowMm: Math.max(spacing.bottomGapFollowMm, minBottom),
  };
}

function invoicePresetFor(page: PageMm): InvoiceLayout | null {
  const found = INVOICE_PAGE_SIZES.find(
    (entry) => entry.widthMm === page.widthMm && entry.heightMm === page.heightMm,
  );
  return found ? defaultLayoutFor(found.key) : null;
}

/** Abstand zwischen Inhalt und Seitenzahl. */
function pageNumberGap(page: PageMm): number {
  return Math.min(page.widthMm, page.heightMm) >= 120 ? 2 : 1;
}

/** Lage der Seitenzahl direkt unter dem tiefer reichenden Inhaltsbereich. */
function pageNumberBelow(
  spacing: Pick<DocumentSpacing, 'bottomGapFirstMm' | 'bottomGapFollowMm'>,
  page: PageMm,
): number {
  const end = page.heightMm - Math.min(spacing.bottomGapFirstMm, spacing.bottomGapFollowMm);
  const limit = Math.max(roundMm((280 / PAGE_HEIGHT_MM) * page.heightMm), page.heightMm - 8);
  const y = roundMm(end + pageNumberGap(page));
  return y <= limit ? y : roundMm(end + Math.max(0, Math.min(1, limit - end)));
}

/** Reserviert unter dem Inhalt einen Streifen für die Seitenzahl über dem bisherigen Rand. */
function presetSpacing(page: PageMm): DocumentSpacing {
  const spacing = legacySpacing(page);
  if (page.heightMm < 100) return spacing;
  const band = roundMm(documentTypography(page).pageNumberLineMm + 2 * pageNumberGap(page));
  return {
    ...spacing,
    bottomGapFirstMm: roundMm(spacing.bottomGapFirstMm + band),
    bottomGapFollowMm: roundMm(spacing.bottomGapFollowMm + band),
  };
}

function defaultMeasures(page: PageMm): DocumentBlockMeasures {
  const invoice = invoicePresetFor(page);
  if (invoice) {
    return {
      addressXMm: invoice.addressXMm,
      addressYMm: invoice.addressYMm,
      addressWidthMm: invoice.addressWidthMm,
      addressHeightMm: invoice.addressHeightMm,
      patientXMm: invoice.addressXMm,
      patientYMm: invoice.addressYMm,
      dateRightMm: invoice.metaRightMm,
      dateYMm: invoice.metaYMm,
      pageNumberXMm: invoice.pageNumberXMm,
      pageNumberYMm: pageNumberBelow(legacySpacing(page), page),
    };
  }
  const type = documentTypography(page);
  const edge = roundMm(Math.max(5, Math.min(20, page.widthMm * 0.08)));
  // Unterhalb des gezeichneten Briefkopfs, auf sehr niedrigen Formaten anteilig.
  const top = roundMm(
    Math.min(53, Math.max(page.heightMm * 0.18, Math.min(33, page.heightMm * 0.23))),
  );
  const sideBySide = page.widthMm - 2 * edge - type.dateWidthMm - 2;
  const addressWidthMm = roundMm(Math.max(30, Math.min(85, sideBySide)));
  const addressHeightMm = roundMm(Math.max(15, Math.min(40, page.heightMm * 0.15)));
  return {
    addressXMm: edge,
    addressYMm: top,
    addressWidthMm,
    addressHeightMm,
    patientXMm: edge,
    patientYMm: top,
    dateRightMm: edge,
    dateYMm: top,
    pageNumberXMm: roundMm(Math.max(0, page.widthMm - edge - type.pageNumberWidthMm)),
    pageNumberYMm: pageNumberBelow(legacySpacing(page), page),
  };
}

/**
 * Fester Schwellwert für den Hinweis zum Inhaltsbeginn der Folgeseiten: der voreingestellte
 * obere Abstand der Kopfbausteine (Adressfeld bzw. Patientenblock und Datum) dieses Formats.
 * Auf DIN A4 sind das 53 mm. Eingestellte Maße ändern ihn nicht.
 */
export function defaultHeadTopMm(page: PageMm): number {
  const { addressYMm, patientYMm, dateYMm } = defaultMeasures(page);
  return Math.min(addressYMm, patientYMm, dateYMm);
}

/** Flächen der aktiven Bausteine der ersten Seite. */
export function documentBlocks(layout: DocumentBlocks, page: PageMm) {
  const type = documentTypography(page);
  const address: DocumentBox | null =
    layout.recipientBlock === 'address'
      ? {
          xMm: layout.addressXMm,
          yMm: layout.addressYMm,
          widthMm: layout.addressWidthMm,
          heightMm: layout.addressHeightMm,
        }
      : null;
  const patient: DocumentBox | null =
    layout.recipientBlock === 'patient'
      ? {
          xMm: layout.patientXMm,
          yMm: layout.patientYMm,
          widthMm: type.patientWidthMm,
          heightMm: roundMm(2 * type.bodyLineMm),
        }
      : null;
  const dateLines = (layout.dateEnabled ? 1 : 0) + (layout.kindEnabled ? 1 : 0);
  const dateWidth = layout.kindEnabled ? type.kindWidthMm : type.dateWidthMm;
  const date: DocumentBox | null =
    dateLines > 0
      ? {
          xMm: roundMm(documentDateRightEdgeMm(layout, page) - dateWidth),
          yMm: layout.dateYMm,
          widthMm: dateWidth,
          heightMm: roundMm(dateLines * type.dateLineMm),
        }
      : null;
  const pageNumber: DocumentBox | null =
    layout.pageNumberMode !== 'off'
      ? {
          xMm: layout.pageNumberXMm,
          yMm: layout.pageNumberYMm,
          widthMm: type.pageNumberWidthMm,
          heightMm: type.pageNumberLineMm,
        }
      : null;
  return { address, patient, date, pageNumber };
}

/** Rechte Kante des Datums: Seitenbreite minus Abstand rechts, wie beim Datenblock. */
export function documentDateRightEdgeMm(
  layout: { dateRightMm: number },
  page: { widthMm: number },
): number {
  return page.widthMm - layout.dateRightMm;
}

export function documentShowsPageNumber(mode: DocumentPageNumberMode, pages: number): boolean {
  return mode === 'always' || (mode === 'multiple' && pages > 1);
}

export function documentPageNumberText(page: number, pages: number): string {
  return `Seite ${page} von ${pages}`;
}

export type DocumentPatient = {
  salutation: string;
  name: string;
  street: string;
  houseNumber: string;
  postalCode: string;
  city: string;
  /** TT.MM.JJJJ */
  birthDate?: string;
};

export function documentAddressLines(patient: DocumentPatient): string[] {
  return [
    patient.salutation,
    patient.name,
    [patient.street, patient.houseNumber].filter((part) => part.trim().length > 0).join(' '),
    `${patient.postalCode} ${patient.city}`.trim(),
  ].filter((line) => line.trim().length > 0);
}

export function documentPatientLines(patient: DocumentPatient): string[] {
  const birth = patient.birthDate?.trim();
  return [patient.name, birth ? `geb. ${birth}` : ''].filter((line) => line.trim().length > 0);
}

export function documentDateLines(
  layout: DocumentBlockSwitches,
  kind: DocumentTemplateKind,
  date: string,
): string[] {
  return [
    ...(layout.dateEnabled ? [date] : []),
    ...(layout.kindEnabled ? [documentTemplateKindLabel(kind)] : []),
  ];
}

/** Zeilenabstand im Adressfeld. Vier Zeilen passen immer in die Höhe. */
export function documentAddressLineMm(layout: { addressHeightMm: number }, page: PageMm): number {
  return Math.min(documentTypography(page).bodyLineMm, layout.addressHeightMm / 4);
}

/** Schriftgröße im Adressfeld, bei geringer Höhe verkleinert. */
export function documentAddressPt(layout: { addressHeightMm: number }, page: PageMm): number {
  const type = documentTypography(page);
  return (type.bodyPt * documentAddressLineMm(layout, page)) / type.bodyLineMm;
}

const bottomOf = (box: DocumentBox) => roundMm(box.yMm + box.heightMm);
const rightOf = (box: DocumentBox) => roundMm(box.xMm + box.widthMm);

function overlaps(a: DocumentBox, b: DocumentBox): boolean {
  return a.xMm < rightOf(b) && b.xMm < rightOf(a) && a.yMm < bottomOf(b) && b.yMm < bottomOf(a);
}

function contentBox(layout: DocumentSpacing, page: PageMm, first: boolean): DocumentBox {
  const top = first ? layout.contentTopFirstMm : layout.contentTopFollowMm;
  const bottom = first ? layout.bottomGapFirstMm : layout.bottomGapFollowMm;
  return {
    xMm: layout.marginLeftMm,
    yMm: top,
    widthMm: roundMm(page.widthMm - layout.marginLeftMm - layout.marginRightMm),
    heightMm: roundMm(page.heightMm - top - bottom),
  };
}

function headBottom(layout: DocumentBlocks, page: PageMm): number | null {
  const { address, patient, date } = documentBlocks(layout, page);
  const boxes = [address, patient, date].filter((box): box is DocumentBox => box !== null);
  return boxes.length > 0 ? Math.max(...boxes.map(bottomOf)) : null;
}

/** Stellt das Datum unter den Empfänger, wenn beide nebeneinander nicht passen. */
function separateDate<T extends DocumentBlocks>(layout: T, page: PageMm): T {
  const { address, patient, date } = documentBlocks(layout, page);
  const recipient = address ?? patient;
  if (!recipient || !date || !overlaps(recipient, date)) return layout;
  return { ...layout, dateYMm: roundMm(bottomOf(recipient) + 1) };
}

function placePageNumber(layout: DocumentLayout, page: PageMm): DocumentLayout {
  const collides = (candidate: DocumentLayout) => {
    const { address, patient, date, pageNumber } = documentBlocks(candidate, page);
    if (!pageNumber) return false;
    return [
      address,
      patient,
      date,
      contentBox(candidate, page, true),
      contentBox(candidate, page, false),
    ].some((box) => box !== null && overlaps(pageNumber, box));
  };
  layout = { ...layout, pageNumberYMm: pageNumberBelow(layout, page) };
  if (!collides(layout)) return layout;
  const type = documentTypography(page);
  const lowest = roundMm(
    page.heightMm - Math.min(layout.bottomGapFirstMm, layout.bottomGapFollowMm) + 1,
  );
  for (const y of [lowest, 3, 1]) {
    const candidate = { ...layout, pageNumberYMm: y };
    if (!collides(candidate) && y + type.pageNumberLineMm <= page.heightMm) return candidate;
  }
  return layout;
}

/**
 * Ordnet die Bausteine über dem Inhalt an. `keep` erhält einen gespeicherten
 * Inhaltsbeginn, solange er unter allen aktiven Bausteinen liegt.
 */
function arrange(
  spacing: DocumentSpacing,
  blocks: DocumentBlocks,
  page: PageMm,
  keep: boolean,
): DocumentLayout {
  const type = documentTypography(page);
  let layout: DocumentLayout = separateDate({ ...spacing, ...blocks }, page);
  const bottom = headBottom(layout, page);
  if (bottom === null || (keep && spacing.contentTopFirstMm >= bottom)) {
    return placePageNumber(layout, page);
  }
  const limit = Math.floor((page.heightMm - 30 - spacing.bottomGapFirstMm) * 100) / 100;
  const preset = invoicePresetFor(page);
  let top =
    preset && layout.recipientBlock === 'address'
      ? Math.max(preset.contentTopFirstMm, bottom)
      : roundMm(bottom + type.gapMm);
  if (top > limit) top = Math.max(bottom, Math.min(limit, roundMm(bottom + 2)));
  if (top > limit) {
    // Wenig Platz: Bausteine nach oben rücken und das Adressfeld bei Bedarf kürzen.
    const { address, patient, date } = documentBlocks(layout, page);
    const highest = Math.min(...[address, patient, date].flatMap((box) => (box ? [box.yMm] : [])));
    const shift = Math.min(Math.max(0, highest - 2), top - limit);
    const up = (value: number) => roundMm(Math.max(0, value - shift));
    layout = {
      ...layout,
      addressYMm: up(layout.addressYMm),
      patientYMm: up(layout.patientYMm),
      dateYMm: up(layout.dateYMm),
    };
    if (layout.recipientBlock === 'address') {
      layout.addressHeightMm = roundMm(
        Math.max(15, Math.min(layout.addressHeightMm, limit - layout.addressYMm)),
      );
      layout = separateDate({ ...layout, dateYMm: layout.addressYMm }, page);
    }
    top = Math.max(8, headBottom(layout, page) ?? 8);
    if (keep && top > limit && layout.recipientBlock === 'address') {
      // Auf sehr kleinen eigenen Formaten passt kein Adressfeld über den Inhalt.
      return arrange(spacing, { ...blocks, recipientBlock: 'patient' }, page, keep);
    }
  }
  return placePageNumber({ ...layout, contentTopFirstMm: roundMm(Math.max(8, top)) }, page);
}

/**
 * Voreinstellungen der Abstände und Bausteine für Art und Format. `reused` gilt, wenn
 * Folgeseiten das Briefpapier der ersten Seite übernehmen.
 */
export function defaultDocumentLayout(
  kind: DocumentTemplateKind,
  page: PageMm,
  switches: DocumentBlockSwitches = defaultDocumentSwitches(kind),
  reused = false,
): DocumentLayout {
  const blocks = { ...switches, ...defaultMeasures(page) };
  const spacing =
    kind === 'letter' ? letterSpacing(page, presetSpacing(page)) : presetSpacing(page);
  let layout = arrange(spacing, blocks, page, false);
  if (documentBlocksError(layout, page) || spacingProblem(layout, page)) {
    const fallback =
      kind === 'letter' ? letterSpacing(page, legacySpacing(page)) : legacySpacing(page);
    layout = arrange(fallback, blocks, page, false);
  }
  return withFollowBelowHeader(layout, reused);
}

export function defaultDocumentSpacing(
  page: PageMm,
  kind: DocumentTemplateKind = 'letter',
): DocumentSpacing {
  return pickSpacing(defaultDocumentLayout(kind, page));
}

/** Übernimmt früher gespeicherte Abstände und setzt den Inhaltsbeginn bei Bedarf unter die Bausteine. */
export function convertLegacyDocumentLayout(
  kind: DocumentTemplateKind,
  page: PageMm,
  stored: Partial<DocumentSpacing>,
): DocumentLayout {
  const spacing = spacingOf(stored, page);
  return arrange(
    spacing,
    { ...defaultDocumentSwitches(kind), ...defaultMeasures(page) },
    page,
    true,
  );
}

export function pickSpacing(layout: DocumentSpacing): DocumentSpacing {
  return Object.fromEntries(
    DOCUMENT_SPACING_KEYS.map((key) => [key, layout[key]]),
  ) as DocumentSpacing;
}

export function pickSwitches(layout: DocumentBlockSwitches): DocumentBlockSwitches {
  return {
    recipientBlock: layout.recipientBlock,
    dateEnabled: layout.dateEnabled,
    kindEnabled: layout.kindEnabled,
    pageNumberMode: layout.pageNumberMode,
  };
}

export function pickBlocks(layout: DocumentBlocks): DocumentBlocks {
  return {
    ...pickSwitches(layout),
    ...(Object.fromEntries(
      DOCUMENT_BLOCK_KEYS.map((key) => [key, layout[key]]),
    ) as DocumentBlockMeasures),
  };
}

export function defaultDocumentLetterhead(
  kind: DocumentTemplateKind,
  reused = false,
): DocumentLetterheadLayout {
  const pageSize = defaultDocumentPageSize(kind);
  const layout = {
    kind,
    pageSize,
    customWidthMm: null,
    customHeightMm: null,
  };
  return {
    ...layout,
    ...defaultDocumentLayout(kind, documentPageSizeMm(layout), undefined, reused),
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

export function sameDocumentFormat(a: PageMm, b: PageMm): boolean {
  return roundMm(a.widthMm) === roundMm(b.widthMm) && roundMm(a.heightMm) === roundMm(b.heightMm);
}

/** Kopiert die gemeinsamen Maße. Welche Bausteine aktiv sind, bleibt unverändert. */
export function copyDocumentMeasures<T extends DocumentLayout>(
  target: T,
  source: { invoice: InvoiceLayout } | { document: DocumentLayout },
): T {
  if ('document' in source) {
    return {
      ...target,
      ...pickSpacing(source.document),
      ...pickBlocks(source.document),
      ...pickSwitches(target),
    };
  }
  const invoice = source.invoice;
  return {
    ...target,
    addressXMm: invoice.addressXMm,
    addressYMm: invoice.addressYMm,
    addressWidthMm: invoice.addressWidthMm,
    addressHeightMm: invoice.addressHeightMm,
    patientXMm: invoice.addressXMm,
    patientYMm: invoice.addressYMm,
    dateRightMm: invoice.metaRightMm,
    dateYMm: invoice.metaYMm,
    contentTopFirstMm: invoice.contentTopFirstMm,
    contentTopFollowMm: invoice.contentTopFollowMm,
    bottomGapFirstMm: invoice.bottomGapFirstMm,
    bottomGapFollowMm: invoice.bottomGapFollowMm,
    pageNumberXMm: invoice.pageNumberXMm,
    pageNumberYMm: invoice.pageNumberYMm,
  };
}

/** Setzt alle Maße auf die Voreinstellung. Format und aktive Bausteine bleiben. */
export function resetDocumentMeasures(
  layout: DocumentLetterheadLayout,
  reused = false,
): DocumentLetterheadLayout {
  return {
    ...layout,
    ...defaultDocumentLayout(layout.kind, documentPageSizeMm(layout), pickSwitches(layout), reused),
  };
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
  return documentSpacingError(layout) ?? documentBlocksError(layout, documentPageSizeMm(layout));
}

export function documentSpacingError(layout: DocumentLetterheadLayout): string | null {
  return spacingProblem(layout, documentPageSizeMm(layout));
}

function spacingFields(page: PageMm): Array<[keyof DocumentSpacing, string, number, number]> {
  return [
    ['contentTopFirstMm', 'Inhaltsbeginn, erste Seite', 8, page.heightMm - 20],
    ['contentTopFollowMm', 'Inhaltsbeginn, Folgeseiten', 8, page.heightMm - 20],
    ['bottomGapFirstMm', 'Abstand zum Seitenende, erste Seite', 8, 80],
    ['bottomGapFollowMm', 'Abstand zum Seitenende, Folgeseiten', 8, 80],
    ['marginLeftMm', 'Rand links', 8, Math.min(40, page.widthMm / 3)],
    ['marginRightMm', 'Rand rechts', 8, Math.min(40, page.widthMm / 3)],
  ];
}

/** Dieselben Spannen, die `documentLetterheadError` auf diesem Format prüft. */
export function documentMeasureRanges(
  layout: DocumentBlocks,
  page: PageMm,
): Record<keyof (DocumentSpacing & DocumentBlockMeasures), MeasureRange> {
  return Object.fromEntries([
    ...spacingFields(page).map(([key, , min, max]) => [key, { min, max }]),
    ...blockFields(layout, page).map(({ key, min, max }) => [key, { min, max }]),
  ]) as Record<keyof (DocumentSpacing & DocumentBlockMeasures), MeasureRange>;
}

function spacingProblem(layout: DocumentSpacing, page: PageMm): string | null {
  if (page.widthMm <= 0 || page.heightMm <= 0) return null;
  const fields = spacingFields(page).map(
    ([key, label, min, max]) => [label, layout[key], min, max] as const,
  );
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

type BlockField = {
  key: keyof DocumentBlockMeasures;
  label: string;
  min: number;
  max: number;
  active: boolean;
};

/** Spannen wie im Rechnungslayout, auf das Format umgerechnet. */
function blockFields(layout: DocumentBlocks, page: PageMm): BlockField[] {
  const { widthMm: width, heightMm: height } = page;
  const type = documentTypography(page);
  const sx = (value: number) => roundMm((value / PAGE_WIDTH_MM) * width);
  const sy = (value: number) => roundMm((value / PAGE_HEIGHT_MM) * height);
  const address = layout.recipientBlock === 'address';
  const patient = layout.recipientBlock === 'patient';
  const date = layout.dateEnabled || layout.kindEnabled;
  const number = layout.pageNumberMode !== 'off';
  const dateWidth = layout.kindEnabled ? type.kindWidthMm : type.dateWidthMm;
  const dateName = layout.dateEnabled ? 'Datum' : 'Dokumentart';
  const field = (
    key: keyof DocumentBlockMeasures,
    label: string,
    min: number,
    max: number,
    active: boolean,
  ) => ({
    key,
    label,
    min,
    max: roundMm(Math.max(min, max)),
    active,
  });
  return [
    field('addressXMm', 'Adressfeld: Abstand links', 0, sx(160), address),
    field('addressYMm', 'Adressfeld: Abstand oben', 0, sy(220), address),
    field('addressWidthMm', 'Adressfeld: Breite', 30, Math.min(120, width - 8), address),
    field('addressHeightMm', 'Adressfeld: Höhe', 15, 80, address),
    field('patientXMm', 'Patientenblock: Abstand links', 0, width - type.patientWidthMm, patient),
    field('patientYMm', 'Patientenblock: Abstand oben', 0, sy(220), patient),
    field('dateRightMm', `${dateName}: Abstand rechts`, 0, width - dateWidth, date),
    field('dateYMm', `${dateName}: Abstand oben`, 0, sy(220), date),
    field(
      'pageNumberXMm',
      'Seitenzahl: Abstand links',
      0,
      Math.min(sx(190), width - type.pageNumberWidthMm),
      number,
    ),
    field('pageNumberYMm', 'Seitenzahl: Abstand oben', 0, Math.max(sy(280), height - 8), number),
  ];
}

const mmText = (value: number) => String(roundMm(value)).replace('.', ',');

export function documentBlocksError(layout: DocumentLayout, page: PageMm): string | null {
  if (!isDocumentRecipientBlock(layout.recipientBlock)) {
    return 'Bitte Adressfeld, Patientenblock oder keinen Baustein wählen.';
  }
  if (!isDocumentPageNumberMode(layout.pageNumberMode)) {
    return 'Die Auswahl für die Seitenzahl ist ungültig.';
  }
  for (const field of blockFields(layout, page)) {
    if (!field.active) continue;
    const value = layout[field.key];
    if (!Number.isFinite(value)) return `${field.label} ist keine Zahl.`;
    const rounded = roundMm(value);
    if (rounded < field.min || rounded > field.max) {
      return `${field.label} muss zwischen ${mmText(field.min)} und ${mmText(field.max)} mm liegen.`;
    }
  }
  const { address, patient, date, pageNumber } = documentBlocks(layout, page);
  if (address && (rightOf(address) > page.widthMm || bottomOf(address) > page.heightMm)) {
    return 'Das Adressfeld ragt über die Seite hinaus.';
  }
  const dateName = layout.dateEnabled ? 'Das Datum' : 'Die Dokumentart';
  if (date && address && overlaps(date, address)) return `${dateName} überdeckt das Adressfeld.`;
  if (date && patient && overlaps(date, patient))
    return `${dateName} überdeckt den Patientenblock.`;
  const heads: Array<[DocumentBox | null, string]> = [
    [address, 'das Adressfeld'],
    [patient, 'den Patientenblock'],
    [date, layout.dateEnabled ? 'das Datum' : 'die Dokumentart'],
  ];
  for (const [box, accusative] of heads) {
    if (box && roundMm(layout.contentTopFirstMm) < bottomOf(box)) {
      return `Der Inhalt überdeckt ${accusative}. Der Inhaltsbeginn der ersten Seite muss mindestens ${mmText(bottomOf(box))} mm betragen.`;
    }
  }
  if (pageNumber) {
    for (const [box, accusative] of heads) {
      if (box && overlaps(pageNumber, box)) return `Die Seitenzahl überdeckt ${accusative}.`;
    }
    if (overlaps(pageNumber, contentBox(layout, page, true))) {
      return 'Die Seitenzahl überdeckt den Inhalt der ersten Seite. Bitte über oder unter den Inhalt setzen.';
    }
    if (overlaps(pageNumber, contentBox(layout, page, false))) {
      return 'Die Seitenzahl überdeckt den Inhalt der Folgeseiten. Bitte über oder unter den Inhalt setzen.';
    }
  }
  return null;
}

/** Ersetzt ungültige Maße abgeschalteter Bausteine durch die Voreinstellung. */
export function sanitizeHiddenBlocks<T extends DocumentBlocks>(layout: T, page: PageMm): T {
  const defaults = defaultMeasures(page);
  const gaps = layout as Partial<DocumentSpacing>;
  if (Number.isFinite(gaps.bottomGapFirstMm) && Number.isFinite(gaps.bottomGapFollowMm)) {
    defaults.pageNumberYMm = pageNumberBelow(gaps as DocumentSpacing, page);
  }
  const next = { ...layout };
  for (const field of blockFields(layout, page)) {
    if (field.active) continue;
    const value = next[field.key];
    if (!Number.isFinite(value) || value < field.min || value > field.max) {
      next[field.key] = defaults[field.key];
    }
  }
  return next;
}

/**
 * Wechselt das Format. Angepasste, gültige Maße bleiben erhalten, sonst gelten die
 * Voreinstellungen des neuen Formats mit denselben aktiven Bausteinen.
 */
export function resizeDocumentLayout(
  layout: DocumentLetterheadLayout,
  target: Pick<DocumentLetterheadLayout, 'pageSize' | 'customWidthMm' | 'customHeightMm'>,
  reused = false,
): DocumentLetterheadLayout {
  const candidate = { ...layout, ...target };
  const page = documentPageSizeMm(candidate);
  const valid = (value: number) =>
    Number.isFinite(value) &&
    value >= DOCUMENT_CUSTOM_SIZE_MIN_MM &&
    value <= DOCUMENT_CUSTOM_SIZE_MAX_MM;
  if (!valid(page.widthMm) || !valid(page.heightMm)) return candidate;
  const switches = pickSwitches(layout);
  const previous = defaultDocumentLayout(layout.kind, documentPageSizeMm(layout), switches, reused);
  const untouched = [...DOCUMENT_SPACING_KEYS, ...DOCUMENT_BLOCK_KEYS].every(
    (key) => layout[key] === previous[key],
  );
  if (!untouched && !documentLetterheadError(candidate)) return candidate;
  return { ...candidate, ...defaultDocumentLayout(layout.kind, page, switches, reused) };
}

export function roundDocumentLetterhead(
  layout: DocumentLetterheadLayout,
): DocumentLetterheadLayout {
  const measures = pickBlocks(layout);
  for (const key of DOCUMENT_BLOCK_KEYS) measures[key] = roundMm(measures[key]);
  const spacing = pickSpacing(layout);
  for (const key of DOCUMENT_SPACING_KEYS) spacing[key] = roundMm(spacing[key]);
  if (layout.pageSize !== 'custom') {
    return {
      kind: layout.kind,
      pageSize: layout.pageSize,
      customWidthMm: null,
      customHeightMm: null,
      ...spacing,
      ...measures,
    };
  }
  return {
    kind: layout.kind,
    pageSize: 'custom',
    customWidthMm: layout.customWidthMm == null ? null : roundMm(layout.customWidthMm),
    customHeightMm: layout.customHeightMm == null ? null : roundMm(layout.customHeightMm),
    ...spacing,
    ...measures,
  };
}

/** Ergänzt fehlende Abstände mit den bisherigen festen Werten. */
export function spacingOf(
  layout: Partial<DocumentSpacing> | null | undefined,
  page: { widthMm: number; heightMm: number },
): DocumentSpacing {
  const fallback = legacySpacing(page);
  if (!layout) return fallback;
  for (const key of DOCUMENT_SPACING_KEYS) fallback[key] = finiteOr(layout[key], fallback[key]);
  return fallback;
}

/** Vollständiges Layout für die PDF-Erzeugung. */
export function documentLayoutOf(
  kind: DocumentTemplateKind,
  page: PageMm,
  layout: Partial<DocumentLayout> | null | undefined,
): DocumentLayout {
  if (!layout) return defaultDocumentLayout(kind, page);
  if (!isDocumentRecipientBlock(layout.recipientBlock)) {
    return convertLegacyDocumentLayout(kind, page, layout);
  }
  const fallback = defaultDocumentLayout(kind, page);
  const result: DocumentLayout = { ...spacingOf(layout, page), ...pickBlocks(fallback) };
  result.recipientBlock = layout.recipientBlock;
  result.dateEnabled = layout.dateEnabled ?? fallback.dateEnabled;
  result.kindEnabled = layout.kindEnabled ?? fallback.kindEnabled;
  if (isDocumentPageNumberMode(layout.pageNumberMode))
    result.pageNumberMode = layout.pageNumberMode;
  for (const key of DOCUMENT_BLOCK_KEYS) result[key] = finiteOr(layout[key], fallback[key]);
  return result;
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

/** Behält Abstände bei und ordnet die Bausteine mit den Voreinstellungen des Formats darüber an. */
export function fitDocumentBlocks(
  spacing: DocumentSpacing,
  switches: DocumentBlockSwitches,
  page: PageMm,
): DocumentLayout {
  return arrange(spacing, { ...switches, ...defaultMeasures(page) }, page, true);
}
