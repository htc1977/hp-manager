/**
 * Rechnungslayout der Praxis, Millimeter auf A4.
 * Dieselben Werte setzen Vorschau und PDF.
 */

export const PAGE_WIDTH_MM = 210;
export const PAGE_HEIGHT_MM = 297;
export const MM_TO_PT = 72 / 25.4;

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

/** Entspricht dem bisherigen Aufbau, solange die Praxis nichts verschoben hat. */
export const DEFAULT_INVOICE_LAYOUT: InvoiceLayout = {
  addressXMm: 24,
  addressYMm: 53,
  addressWidthMm: 85,
  addressHeightMm: 40,
  metaXMm: 125,
  metaYMm: 53,
  contentTopFirstMm: 100,
  contentTopFollowMm: 28,
  bottomGapFirstMm: 22,
  bottomGapFollowMm: 18,
  pageNumberXMm: 155,
  pageNumberYMm: 14,
  qrSizeMm: 32,
  contentRightMm: CONTENT_RIGHT_MM,
  rowPaddingMm: DEFAULT_ROW_PADDING_MM,
};

export type InvoiceLayout = {
  addressXMm: number;
  addressYMm: number;
  addressWidthMm: number;
  addressHeightMm: number;
  metaXMm: number;
  metaYMm: number;
  contentTopFirstMm: number;
  contentTopFollowMm: number;
  bottomGapFirstMm: number;
  bottomGapFollowMm: number;
  pageNumberXMm: number;
  pageNumberYMm: number;
  qrSizeMm: number;
  /** Rechte Kante von Datenblock, Tabelle und GiroCode. */
  contentRightMm: number;
  /** Innenabstand einer Tabellenzeile, auf allen vier Seiten gleich. */
  rowPaddingMm: number;
};

export type LetterheadKind = 'svg' | 'pdf';

export type InvoiceLayoutView = {
  layout: InvoiceLayout;
  letterheadFirst: LetterheadKind | null;
  letterheadFollow: LetterheadKind | null;
  letterheadFirstVersion: string | null;
  letterheadFollowVersion: string | null;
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
  return Math.max(30, PAGE_HEIGHT_MM - top - bottom);
}

export function layoutError(layout: InvoiceLayout): string | null {
  const fields: Array<[string, number, number, number]> = [
    ['Adressfeld, links', layout.addressXMm, 0, 160],
    ['Adressfeld, oben', layout.addressYMm, 0, 220],
    ['Adressfeld, Breite', layout.addressWidthMm, 30, 120],
    ['Adressfeld, Höhe', layout.addressHeightMm, 15, 80],
    ['Datenblock, links', layout.metaXMm, 80, 190],
    ['Datenblock, oben', layout.metaYMm, 0, 220],
    ['Inhaltsbeginn, erste Seite', layout.contentTopFirstMm, 40, 220],
    ['Inhaltsbeginn, Folgeseiten', layout.contentTopFollowMm, 10, 160],
    ['Abstand zum Seitenende, erste Seite', layout.bottomGapFirstMm, 8, 80],
    ['Abstand zum Seitenende, Folgeseiten', layout.bottomGapFollowMm, 8, 80],
    ['Seite x, links', layout.pageNumberXMm, 0, 190],
    ['Seite x, oben', layout.pageNumberYMm, 0, 280],
    ['GiroCode', layout.qrSizeMm, 15, 70],
    ['Rechte Kante', layout.contentRightMm, 150, 205],
    ['Innenabstand der Zeilen', layout.rowPaddingMm, 0, 6],
  ];
  for (const [label, value, min, max] of fields) {
    if (!Number.isFinite(value)) return `${label} ist keine Zahl.`;
    const rounded = Math.round(value * 100) / 100;
    if (rounded < min || rounded > max) {
      return `${label} liegt außerhalb von ${min} bis ${max} mm.`;
    }
  }
  if (
    layout.contentTopFirstMm + layout.bottomGapFirstMm > 250 ||
    layout.contentTopFollowMm + layout.bottomGapFollowMm > 250
  ) {
    return 'Für den Inhalt bleibt zu wenig Platz auf der Seite.';
  }
  if (layout.addressXMm + layout.addressWidthMm > PAGE_WIDTH_MM) {
    return 'Das Adressfeld ragt über die Seite hinaus.';
  }
  if (layout.contentRightMm <= layout.metaXMm + 36) {
    return 'Der Datenblock braucht Platz bis zur rechten Kante.';
  }
  if (layout.contentRightMm - layout.qrSizeMm < 120) {
    return 'Der GiroCode passt nicht mehr neben den Zahlungstext.';
  }
  return null;
}

export function roundLayout(layout: InvoiceLayout): InvoiceLayout {
  const round = (value: number) => Math.round(value * 100) / 100;
  return {
    addressXMm: round(layout.addressXMm),
    addressYMm: round(layout.addressYMm),
    addressWidthMm: round(layout.addressWidthMm),
    addressHeightMm: round(layout.addressHeightMm),
    metaXMm: round(layout.metaXMm),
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
