/**
 * Rechnungslayout der Praxis, Millimeter auf dem gewählten Format.
 * Dieselben Werte setzen Vorschau und PDF.
 */

export const PAGE_WIDTH_MM = 210;
export const PAGE_HEIGHT_MM = 297;
export const MM_TO_PT = 72 / 25.4;

export const INVOICE_PAGE_SIZES = [
  { key: 'a4', label: 'DIN A4', widthMm: 210, heightMm: 297 },
  { key: 'a5', label: 'DIN A5', widthMm: 148, heightMm: 210 },
  { key: 'letter', label: 'Letter', widthMm: 215.9, heightMm: 279.4 },
] as const;

export type InvoicePageSize = (typeof INVOICE_PAGE_SIZES)[number]['key'];

export function isInvoicePageSize(value: string): value is InvoicePageSize {
  return INVOICE_PAGE_SIZES.some((entry) => entry.key === value);
}

export function invoicePageSizeLabel(key: string): string {
  return INVOICE_PAGE_SIZES.find((entry) => entry.key === key)?.label ?? key;
}

export function pageSizeMm(size: InvoicePageSize | string | null | undefined): {
  widthMm: number;
  heightMm: number;
} {
  const found = INVOICE_PAGE_SIZES.find((entry) => entry.key === size);
  return found
    ? { widthMm: found.widthMm, heightMm: found.heightMm }
    : { widthMm: PAGE_WIDTH_MM, heightMm: PAGE_HEIGHT_MM };
}

/** Linke Kante der Tabelle. Dieselbe Kante nutzt das PDF. */
export const CONTENT_LEFT_MM = 20;
/**
 * Rechte Kante von Datenblock, Tabelle und GiroCode.
 * 200 mm ist die rechte Kante des rechtsbündigen Textes auf üblichen Briefbögen.
 */
export const CONTENT_RIGHT_MM = 200;
export const META_LINE_MM = 3.6;
/**
 * Abstand zwischen der Beschriftungsspalte und der Wertspalte im Datenblock.
 */
export const META_COLUMN_GAP_MM = 12;

/** Rechte Kante des Datenblocks: Seitenbreite minus Abstand rechts. */
export function metaRightEdgeMm(layout: {
  pageSize: InvoicePageSize | string;
  metaRightMm: number;
}): number {
  return pageSizeMm(layout.pageSize).widthMm - layout.metaRightMm;
}

/** Linke Kante der Beschriftungsspalte. Die Werte enden auf `contentRightMm`. */
export function metaColumnOriginMm(input: {
  labelWidthMm: number;
  valueWidthMm: number;
  contentRightMm: number;
}): { labelXMm: number; valueXMm: number; gapMm: number } {
  const valueXMm = input.contentRightMm - input.valueWidthMm;
  let labelXMm = valueXMm - META_COLUMN_GAP_MM - input.labelWidthMm;
  let gapMm = META_COLUMN_GAP_MM;
  if (labelXMm < 8) {
    labelXMm = 8;
    gapMm = valueXMm - labelXMm - input.labelWidthMm;
  }
  return { labelXMm, valueXMm, gapMm };
}

export const ADDRESS_LINE_MM = 4.2;
export const DEFAULT_ROW_PADDING_MM = 1.2;
export const LETTERHEAD_BYTE_LIMIT = 8 * 1024 * 1024;

/** Innenabstand einer Tabellenzeile. 0 und ungültige Werte bleiben 0. */
export function rowPaddingOf(value: number | null | undefined): number {
  if (value == null || !Number.isFinite(value) || value <= 0) return 0;
  return value;
}

/** Folgeseiten nutzen das Briefpapier der ersten Seite, wenn sie kein eigenes haben. */
export function reusesFirstLetterhead(first: unknown, follow: unknown): boolean {
  return first != null && follow == null;
}

/** Voreinstellung bei übernommenem Briefpapier: Der Inhalt der Folgeseiten beginnt nicht höher. */
export function withFollowBelowHeader<
  T extends { contentTopFirstMm: number; contentTopFollowMm: number },
>(layout: T, reused: boolean): T {
  if (!reused) return layout;
  return {
    ...layout,
    contentTopFollowMm: Math.max(layout.contentTopFollowMm, layout.contentTopFirstMm),
  };
}

/**
 * Gilt, solange die Praxis nichts verschoben hat. Unter dem Inhalt ist ein Streifen
 * für die Seitenzahl reserviert, darunter bleibt der bisherige Abstand zum Seitenende.
 */
export const DEFAULT_INVOICE_LAYOUT: InvoiceLayout = {
  pageSize: 'a4',
  addressXMm: 24,
  addressYMm: 53,
  addressWidthMm: 85,
  addressHeightMm: 40,
  metaRightMm: 10,
  metaYMm: 53,
  contentTopFirstMm: 100,
  contentTopFollowMm: 28,
  bottomGapFirstMm: 26,
  bottomGapFollowMm: 26,
  pageNumberXMm: 155,
  pageNumberYMm: 273,
  qrSizeMm: 32,
  contentRightMm: CONTENT_RIGHT_MM,
  rowPaddingMm: DEFAULT_ROW_PADDING_MM,
};

const DEFAULT_A5_LAYOUT: InvoiceLayout = {
  pageSize: 'a5',
  addressXMm: 16,
  addressYMm: 38,
  addressWidthMm: 68,
  addressHeightMm: 32,
  metaRightMm: 8,
  metaYMm: 38,
  contentTopFirstMm: 76,
  contentTopFollowMm: 22,
  bottomGapFirstMm: 21,
  bottomGapFollowMm: 21,
  pageNumberXMm: 100,
  pageNumberYMm: 191,
  qrSizeMm: 22,
  contentRightMm: 140,
  rowPaddingMm: DEFAULT_ROW_PADDING_MM,
};

const DEFAULT_LETTER_LAYOUT: InvoiceLayout = {
  pageSize: 'letter',
  addressXMm: 24,
  addressYMm: 50,
  addressWidthMm: 85,
  addressHeightMm: 38,
  metaRightMm: 10.9,
  metaYMm: 50,
  contentTopFirstMm: 96,
  contentTopFollowMm: 26,
  bottomGapFirstMm: 24,
  bottomGapFollowMm: 24,
  pageNumberXMm: 160,
  pageNumberYMm: 257.4,
  qrSizeMm: 32,
  contentRightMm: 205,
  rowPaddingMm: DEFAULT_ROW_PADDING_MM,
};

export function defaultLayoutFor(size: InvoicePageSize, reused = false): InvoiceLayout {
  const preset =
    size === 'a5'
      ? DEFAULT_A5_LAYOUT
      : size === 'letter'
        ? DEFAULT_LETTER_LAYOUT
        : DEFAULT_INVOICE_LAYOUT;
  return withFollowBelowHeader({ ...preset }, reused);
}

export type InvoiceLayout = {
  pageSize: InvoicePageSize;
  addressXMm: number;
  addressYMm: number;
  addressWidthMm: number;
  addressHeightMm: number;
  /** Abstand vom rechten Seitenrand bis zur rechten Kante des Datenblocks. */
  metaRightMm: number;
  metaYMm: number;
  contentTopFirstMm: number;
  contentTopFollowMm: number;
  bottomGapFirstMm: number;
  bottomGapFollowMm: number;
  pageNumberXMm: number;
  pageNumberYMm: number;
  qrSizeMm: number;
  /** Rechte Kante von Tabelle und GiroCode. */
  contentRightMm: number;
  /** Innenabstand einer Tabellenzeile, auf allen vier Seiten gleich. */
  rowPaddingMm: number;
};

export type LetterheadKind = 'svg' | 'pdf';

/** Umgang mit einem mehrseitigen PDF beim Hochladen. */
export type LetterheadPageChoice = 'both' | 'first';

export type InvoiceLayoutView = {
  layout: InvoiceLayout;
  letterheadFirst: LetterheadKind | null;
  letterheadFollow: LetterheadKind | null;
  letterheadFirstVersion: string | null;
  letterheadFollowVersion: string | null;
  fontId: number | null;
  fonts: import('./fonts').PracticeFontInfo[];
  practice: {
    name: string;
    street: string;
    postalCode: string;
    city: string;
    email: string;
    phone: string;
  };
};

export function mmToPt(millimetres: number): number {
  return millimetres * MM_TO_PT;
}

export function contentHeightMm(layout: InvoiceLayout, page: number): number {
  const top = page === 1 ? layout.contentTopFirstMm : layout.contentTopFollowMm;
  const bottom = page === 1 ? layout.bottomGapFirstMm : layout.bottomGapFollowMm;
  return Math.max(30, pageSizeMm(layout.pageSize).heightMm - top - bottom);
}

/** Zulässige Spanne eines Maßes in Millimetern. */
export type MeasureRange = { min: number; max: number };

type LayoutKey = Exclude<keyof InvoiceLayout, 'pageSize'>;

function layoutFields(size: InvoicePageSize): Array<[LayoutKey, string, number, number]> {
  const { widthMm: width, heightMm: height } = pageSizeMm(size);
  const sx = (value: number) => Math.round((value / PAGE_WIDTH_MM) * width * 100) / 100;
  const sy = (value: number) => Math.round((value / PAGE_HEIGHT_MM) * height * 100) / 100;
  return [
    ['addressXMm', 'Adressfeld, links', 0, sx(160)],
    ['addressYMm', 'Adressfeld, oben', 0, sy(220)],
    ['addressWidthMm', 'Adressfeld, Breite', 30, Math.min(120, width - 8)],
    ['addressHeightMm', 'Adressfeld, Höhe', 15, 80],
    ['metaRightMm', 'Datenblock, Abstand rechts', 0, Math.max(0, width - 44)],
    ['metaYMm', 'Datenblock, oben', 0, sy(220)],
    ['contentTopFirstMm', 'Inhaltsbeginn, erste Seite', 40, sy(220)],
    ['contentTopFollowMm', 'Inhaltsbeginn, Folgeseiten', 10, Math.min(160, sy(160))],
    ['bottomGapFirstMm', 'Abstand zum Seitenende, erste Seite', 8, 80],
    ['bottomGapFollowMm', 'Abstand zum Seitenende, Folgeseiten', 8, 80],
    ['pageNumberXMm', 'Seite x, links', 0, Math.min(sx(190), width - 8)],
    ['pageNumberYMm', 'Seite x, oben', 0, Math.min(sy(280), height - 8)],
    ['qrSizeMm', 'GiroCode', 15, 70],
    ['contentRightMm', 'Rechte Kante', Math.min(150, sx(150)), Math.min(sx(205), width - 4)],
    ['rowPaddingMm', 'Innenabstand der Zeilen', 0, 6],
  ];
}

/** Dieselben Spannen, die `layoutError` prüft. */
export function layoutRanges(size: InvoicePageSize): Record<LayoutKey, MeasureRange> {
  return Object.fromEntries(
    layoutFields(size).map(([key, , min, max]) => [key, { min, max }]),
  ) as Record<LayoutKey, MeasureRange>;
}

export function layoutError(layout: InvoiceLayout): string | null {
  if (!isInvoicePageSize(layout.pageSize)) return 'Die Formatgröße ist ungültig.';
  const page = pageSizeMm(layout.pageSize);
  const width = page.widthMm;
  const height = page.heightMm;
  const sy = (value: number) => Math.round((value / PAGE_HEIGHT_MM) * height * 100) / 100;
  const fields = layoutFields(layout.pageSize).map(
    ([key, label, min, max]) => [label, layout[key], min, max] as const,
  );
  for (const [label, value, min, max] of fields) {
    if (!Number.isFinite(value)) return `${label} ist keine Zahl.`;
    const rounded = Math.round(value * 100) / 100;
    if (rounded < min || rounded > max) {
      return `${label} liegt außerhalb von ${min} bis ${max} mm.`;
    }
  }
  if (
    layout.contentTopFirstMm + layout.bottomGapFirstMm > sy(250) ||
    layout.contentTopFollowMm + layout.bottomGapFollowMm > sy(250)
  ) {
    return 'Für den Inhalt bleibt zu wenig Platz auf der Seite.';
  }
  if (layout.addressXMm + layout.addressWidthMm > width) {
    return 'Das Adressfeld ragt über die Seite hinaus.';
  }
  const metaRightEdge = width - layout.metaRightMm;
  if (metaRightEdge < 44) {
    return 'Der Datenblock braucht Platz bis zur rechten Kante.';
  }
  if (metaRightEdge <= layout.addressXMm + layout.addressWidthMm) {
    return 'Der Datenblock läuft in das Adressfeld.';
  }
  const giroRoom = layout.pageSize === 'a5' ? 70 : 120;
  if (layout.contentRightMm - layout.qrSizeMm < giroRoom) {
    return 'Der GiroCode passt nicht mehr neben den Zahlungstext.';
  }
  return null;
}

export function roundLayout(layout: InvoiceLayout): InvoiceLayout {
  const round = (value: number) => Math.round(value * 100) / 100;
  return {
    pageSize: isInvoicePageSize(layout.pageSize) ? layout.pageSize : 'a4',
    addressXMm: round(layout.addressXMm),
    addressYMm: round(layout.addressYMm),
    addressWidthMm: round(layout.addressWidthMm),
    addressHeightMm: round(layout.addressHeightMm),
    metaRightMm: round(layout.metaRightMm),
    metaYMm: round(layout.metaYMm),
    contentTopFirstMm: round(layout.contentTopFirstMm),
    contentTopFollowMm: round(layout.contentTopFollowMm),
    bottomGapFirstMm: round(layout.bottomGapFirstMm),
    bottomGapFollowMm: round(layout.bottomGapFollowMm),
    pageNumberXMm: round(layout.pageNumberXMm),
    pageNumberYMm: round(layout.pageNumberYMm),
    qrSizeMm: round(layout.qrSizeMm),
    contentRightMm: round(layout.contentRightMm),
    rowPaddingMm: round(layout.rowPaddingMm),
  };
}
