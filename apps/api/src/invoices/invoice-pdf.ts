import {
  ADDRESS_LINE_MM,
  CONTENT_LEFT_MM,
  DEFAULT_INVOICE_LAYOUT,
  META_LINE_MM,
  metaColumnOriginMm,
  metaRightEdgeMm,
  mmToPt,
  reusesFirstLetterhead,
  withFollowBelowHeader,
  pageSizeMm,
  rowPaddingOf,
  type InvoiceLayout,
  type InvoiceParties,
} from '@hp/shared';
import PDFDocumentKit from 'pdfkit';
import QRCode from 'qrcode';
import type { LetterheadFile } from '../admin/letterhead-store';
import {
  HELVETICA_FONTS,
  registerPdfFonts,
  type PdfFontFiles,
  type PdfFonts,
} from '../documents/pdf-fonts';
import { markPreviewPages } from '../documents/pdf-preview';
import { underlayLetterhead } from '../documents/pdf-underlay';
import { drawMarkdown, layoutMarkdown } from '../markdown/markdown-pdf';
import {
  cancellationNote,
  formatEuro,
  germanDate,
  signedCents,
  type InvoiceCancellation,
  type PricedLine,
} from './invoice-rules';

const GIRO_HINT =
  'GiroCode für die Überweisung. Mit der Banking-App scannen, Betrag und Verwendungszweck werden übernommen.';

export type InvoicePdfInput = {
  number: string;
  title: string;
  issuedOn: string;
  dueOn: string;
  parties: InvoiceParties;
  lines: PricedLine[];
  exemptNet: string;
  taxableNet: string;
  vatAmount: string;
  grossAmount: string;
  taxNote: string;
  giroText: string | null;
  vatId: string;
  logoPng?: Buffer | null;
  layout?: InvoiceLayout;
  letterheadFirst?: LetterheadFile | null;
  letterheadFollow?: LetterheadFile | null;
  fontFiles?: PdfFontFiles | null;
  cancellation?: InvoiceCancellation;
  preview?: boolean;
};

type DrawInput = InvoicePdfInput & { layout: InvoiceLayout; fonts: PdfFonts };

/** Visuelle Rechnung. Maße, Format und Briefbogen kommen aus dem gespeicherten Layout. */
export async function renderInvoicePdf(input: InvoicePdfInput): Promise<Buffer> {
  const layout =
    input.layout ??
    withFollowBelowHeader(
      DEFAULT_INVOICE_LAYOUT,
      reusesFirstLetterhead(input.letterheadFirst, input.letterheadFollow),
    );
  const page = pageSizeMm(layout.pageSize);
  const pageSize: [number, number] = [mmToPt(page.widthMm), mmToPt(page.heightMm)];
  const qr =
    input.giroText && !input.cancellation
      ? await QRCode.toBuffer(input.giroText, {
          errorCorrectionLevel: 'M',
          margin: 0,
          width: 280,
          color: { dark: '#000000', light: '#ffffff' },
        })
      : null;
  const first = input.letterheadFirst ?? null;
  const follow = input.letterheadFollow ?? first;
  const content = await pdfBuffer(
    (doc) => {
      const fonts = registerPdfFonts(doc, input.fontFiles ?? null);
      if (input.preview) markPreviewPages(doc);
      draw(doc, { ...input, layout, fonts }, qr, {
        first: first === null,
        follow: follow === null,
      });
    },
    pageSize,
    true,
  );
  if (!first && !follow) return content;
  return underlayLetterhead(content, first, follow, pageSize);
}

function draw(
  doc: PDFKit.PDFDocument,
  input: DrawInput,
  qr: Buffer | null,
  generated: { first: boolean; follow: boolean },
): void {
  const layout = input.layout;
  const pageMm = pageSizeMm(layout.pageSize);
  const left = mmToPt(CONTENT_LEFT_MM);
  const right = mmToPt(layout.contentRightMm);
  const width = right - left;
  let page = 1;
  const fonts = input.fonts;

  const bottom = () =>
    mmToPt(pageMm.heightMm - (page === 1 ? layout.bottomGapFirstMm : layout.bottomGapFollowMm));

  const startPage = () => {
    if (page === 1) {
      if (generated.first) {
        drawLetterhead(
          doc,
          input.parties,
          input.vatId,
          left,
          width,
          input.logoPng ?? null,
          false,
          fonts,
        );
      }
      drawHead(doc, input, layout);
    } else {
      doc.addPage({ size: [mmToPt(pageMm.widthMm), mmToPt(pageMm.heightMm)], margin: 0 });
      if (generated.follow) {
        drawLetterhead(
          doc,
          input.parties,
          input.vatId,
          left,
          width,
          input.logoPng ?? null,
          true,
          fonts,
        );
      }
      drawPageNumber(doc, layout, page, fonts);
    }
    doc.y = mmToPt(page === 1 ? layout.contentTopFirstMm : layout.contentTopFollowMm);
  };

  const ensure = (needed: number) => {
    if (doc.y + needed <= bottom()) return;
    page += 1;
    startPage();
    drawTableHeader(doc, input, left, width);
  };

  startPage();
  if (input.cancellation) {
    doc.font(fonts.bold).fontSize(14).fillColor('#000000');
    doc.text('Stornorechnung', left, doc.y, { width });
    doc.moveDown(0.3);
  }
  doc.font(fonts.bold).fontSize(12).fillColor('#000000');
  doc.text(input.title, left, doc.y, { width });
  if (input.cancellation) {
    doc.moveDown(0.3);
    doc.font(fonts.regular).fontSize(9);
    doc.text(cancellationNote(input.cancellation), left, doc.y, { width });
    if (input.cancellation.reason) {
      doc.text(`Grund: ${input.cancellation.reason}`, left, doc.y, { width });
    }
  }
  doc.moveDown(0.45);
  drawTableHeader(doc, input, left, width);
  const followHeight =
    mmToPt(pageMm.heightMm - layout.bottomGapFollowMm - layout.contentTopFollowMm) -
    (16 + mmToPt(rowPaddingOf(layout.rowPaddingMm)));
  drawTable(doc, input, left, width, ensure, { bottom, followHeight });
  drawTotals(doc, input, left, width, ensure);
  if (input.taxNote) {
    ensure(28);
    doc.moveDown(0.4);
    doc
      .font(fonts.regular)
      .fontSize(9)
      .fillColor('#333333')
      .text(input.taxNote, left, doc.y, { width });
    doc.fillColor('#000000');
  }
  if (!input.cancellation) drawPayment(doc, input, qr, left, width, layout, ensure);
}

function drawLetterhead(
  doc: PDFKit.PDFDocument,
  parties: InvoiceParties,
  vatId: string,
  left: number,
  width: number,
  logoPng: Buffer | null,
  compact: boolean,
  fonts: PdfFonts,
): void {
  const practice = parties.practice;
  if (compact) {
    doc.font(fonts.bold).fontSize(10).text(practice.name, left, mmToPt(12), { width });
    return;
  }
  if (logoPng) {
    try {
      doc.image(logoPng, left, mmToPt(10), { fit: [120, 48] });
    } catch {
      // Ein unlesbares Logo lässt den Briefbogen bei den Praxisdaten.
    }
  }
  const textTop = logoPng ? mmToPt(28) : mmToPt(12);
  doc.font(fonts.bold).fontSize(16).text(practice.name, left, textTop, { width });
  doc.font(fonts.regular).fontSize(9);
  const contact = [
    practice.street,
    `${practice.postalCode} ${practice.city}`.trim(),
    [practice.phone, practice.email].filter(Boolean).join(' · '),
    vatId ? `USt-IdNr. ${vatId}` : '',
  ].filter((line) => line.trim().length > 0);
  for (const line of contact) doc.text(line, left, doc.y, { width });
  const rule = Math.min(doc.y + 6, mmToPt(48));
  doc
    .moveTo(left, rule)
    .lineTo(left + width, rule)
    .lineWidth(0.6)
    .stroke();
}

function drawHead(doc: PDFKit.PDFDocument, input: DrawInput, layout: InvoiceLayout): void {
  const fonts = input.fonts;
  const patient = input.parties.patient;
  const address = [
    patient.salutation,
    patient.name,
    [patient.street, patient.houseNumber].filter(Boolean).join(' '),
    `${patient.postalCode} ${patient.city}`.trim(),
  ].filter((line) => line.trim().length > 0);
  const x = mmToPt(layout.addressXMm);
  const y = mmToPt(layout.addressYMm);
  const boxWidth = mmToPt(layout.addressWidthMm);
  const boxHeight = mmToPt(layout.addressHeightMm);
  doc.save();
  doc.rect(x, y, boxWidth, boxHeight).clip();
  let lineY = y;
  const inset = mmToPt(1.5);
  doc.font(fonts.regular).fontSize(9).fillColor('#000000');
  for (const line of address) {
    doc.text(line, x + inset, lineY, { width: boxWidth - inset * 2, lineBreak: false });
    lineY += mmToPt(ADDRESS_LINE_MM);
  }
  doc.restore();

  const meta: Array<[string, string]> = input.cancellation
    ? [
        ['Stornorechnung', input.number],
        ['Datum', germanDate(input.issuedOn)],
        ['Zu Rechnung', input.cancellation.originalNumber],
      ]
    : [
        ['Rechnung', input.number],
        ['Datum', germanDate(input.issuedOn)],
        ['Fällig', germanDate(input.dueOn)],
      ];
  doc.font(fonts.regular).fontSize(8);
  let labelWidth = 0;
  let valueWidth = 0;
  for (const [label, value] of meta) {
    labelWidth = Math.max(labelWidth, doc.widthOfString(label));
    doc.font(fonts.bold);
    valueWidth = Math.max(valueWidth, doc.widthOfString(value));
    doc.font(fonts.regular);
  }
  const columns = metaColumnOriginMm({
    labelWidthMm: labelWidth / (72 / 25.4),
    valueWidthMm: valueWidth / (72 / 25.4),
    contentRightMm: metaRightEdgeMm(layout),
  });
  const labelX = mmToPt(columns.labelXMm);
  const valueX = mmToPt(columns.valueXMm);
  let metaY = mmToPt(layout.metaYMm);
  for (const [label, value] of meta) {
    doc
      .font(fonts.regular)
      .fontSize(8)
      .text(label, labelX, metaY, {
        width: labelWidth + 1,
        lineBreak: false,
      });
    doc
      .font(fonts.bold)
      .fontSize(8)
      .text(value, valueX, metaY, {
        width: valueWidth + 1,
        align: 'right',
        lineBreak: false,
      });
    metaY += mmToPt(META_LINE_MM);
  }
}

function drawPageNumber(
  doc: PDFKit.PDFDocument,
  layout: InvoiceLayout,
  page: number,
  fonts: PdfFonts,
): void {
  doc
    .font(fonts.regular)
    .fontSize(8)
    .fillColor('#000000')
    .text(`Seite ${page}`, mmToPt(layout.pageNumberXMm), mmToPt(layout.pageNumberYMm), {
      width: mmToPt(40),
      align: 'right',
      lineBreak: false,
    });
}

function drawTableHeader(
  doc: PDFKit.PDFDocument,
  input: DrawInput,
  left: number,
  width: number,
): void {
  const pad = mmToPt(rowPaddingOf(input.layout.rowPaddingMm));
  const y = doc.y;
  const columns = columnLayout(left, width);
  const labels: Array<[string, number, number, 'left' | 'right']> = [
    ['Beschreibung', columns[0].x, columns[0].width, 'left'],
    ['Menge', columns[1].x, columns[1].width, 'right'],
    ['Einheit', columns[2].x, columns[2].width, 'left'],
    ['Einzelpreis', columns[3].x, columns[3].width, 'right'],
    ['USt.', columns[4].x, columns[4].width, 'right'],
    ['Netto', columns[5].x, columns[5].width, 'right'],
  ];
  doc.font(input.fonts.bold).fontSize(8).fillColor('#000000');
  for (const [label, x, cell, align] of labels) {
    doc.text(label, x, y + pad, { width: cell, align, lineBreak: false });
  }
  const lineY = y + pad + 12;
  doc
    .moveTo(left, lineY)
    .lineTo(left + width, lineY)
    .stroke();
  doc.y = lineY + 4;
}

function drawTable(
  doc: PDFKit.PDFDocument,
  input: DrawInput,
  left: number,
  width: number,
  ensure: (needed: number) => void,
  pages: { bottom: () => number; followHeight: number },
): void {
  const columns = columnLayout(left, width);
  const pad = mmToPt(rowPaddingOf(input.layout.rowPaddingMm));
  input.lines.forEach((line, index) => {
    if (line.textMarkdown) {
      const layout = layoutMarkdown(doc, line.text, {
        fonts: input.fonts,
        fontSize: 9,
        width: columns[0].width,
      });
      doc.font(input.fonts.regular).fontSize(9);
      const unit = unitLayout(doc, line.unit, columns[2].width);
      const rowInner = Math.max(layout.height, unit.height, 11);
      const whole = rowInner + pad * 2 + 8;
      // Was auf eine Seite passt, bleibt zusammen. Längere Positionen beginnen hier.
      const lead = layout.lines.slice(0, 3).reduce((sum, row) => sum + row.gap + row.height, 0);
      ensure(whole <= pages.followHeight ? whole : Math.max(lead, unit.height, 11) + pad * 2);
      const y = doc.y;
      drawAmounts(doc, input, line, columns, y + pad, unit);
      doc.fillColor('#000000');
      let moved = false;
      const end = drawMarkdown(doc, layout, {
        x: columns[0].x,
        y: y + pad,
        bottom: () => pages.bottom() - pad,
        newPage: () => {
          moved = true;
          ensure(Number.POSITIVE_INFINITY);
          doc.fillColor('#000000');
          return doc.y + pad;
        },
      });
      doc.font(input.fonts.regular).fontSize(9);
      doc.y = (moved ? end : Math.max(end, y + pad + rowInner)) + pad;
      if (index < input.lines.length - 1) doc.y += 2;
      return;
    }
    doc.font(input.fonts.regular).fontSize(9);
    const textHeight = doc.heightOfString(line.text, { width: columns[0].width });
    const unit = unitLayout(doc, line.unit, columns[2].width);
    const rowInner = Math.max(textHeight, unit.height, 11);
    ensure(rowInner + pad * 2 + 8);
    const y = doc.y;
    doc.font(input.fonts.regular).fontSize(9);
    doc.text(line.text, columns[0].x, y + pad, { width: columns[0].width });
    const next = doc.y;
    drawAmounts(doc, input, line, columns, y + pad, unit);
    doc.y = Math.max(next, y + rowInner + pad * 2);
    if (index < input.lines.length - 1) doc.y += 2;
  });
}

function drawAmounts(
  doc: PDFKit.PDFDocument,
  input: DrawInput,
  line: PricedLine,
  columns: TableColumns,
  top: number,
  unit: UnitLayout,
): void {
  doc.font(input.fonts.regular).fontSize(9);
  doc.text(displayQuantity(line), columns[1].x, top, {
    width: columns[1].width,
    align: 'right',
    lineBreak: false,
  });
  drawUnit(doc, line.unit, columns[2].x, top, columns[2].width, unit);
  doc.font(input.fonts.regular).fontSize(9);
  doc.text(euro(line.unitPrice), columns[3].x, top, {
    width: columns[3].width,
    align: 'right',
    lineBreak: false,
  });
  doc.text(line.vat ? '19 %' : '0 %', columns[4].x, top, {
    width: columns[4].width,
    align: 'right',
    lineBreak: false,
  });
  doc.text(euro(line.lineNet), columns[5].x, top, {
    width: columns[5].width,
    align: 'right',
    lineBreak: false,
  });
}

function drawTotals(
  doc: PDFKit.PDFDocument,
  input: DrawInput,
  left: number,
  width: number,
  ensure: (needed: number) => void,
): void {
  ensure(78);
  doc.moveDown(0.5);
  const rows: Array<[string, string]> = [];
  if (input.exemptNet !== '0.00') rows.push(['Netto steuerfrei', euro(input.exemptNet)]);
  if (input.taxableNet !== '0.00') {
    rows.push(['Netto 19 %', euro(input.taxableNet)]);
    rows.push(['Umsatzsteuer 19 %', euro(input.vatAmount)]);
  }
  rows.push(['Gesamtbetrag', euro(input.grossAmount)]);
  for (const [label, value] of rows) {
    const y = doc.y;
    const bold = label === 'Gesamtbetrag';
    doc.font(bold ? input.fonts.bold : input.fonts.regular).fontSize(bold ? 11 : 9);
    doc.text(label, left + width * 0.45, y, { width: width * 0.28 });
    doc.text(value, left + width * 0.73, y, { width: width * 0.27, align: 'right' });
    doc.y = y + (bold ? 16 : 13);
  }
}

function drawPayment(
  doc: PDFKit.PDFDocument,
  input: DrawInput,
  qr: Buffer | null,
  left: number,
  width: number,
  layout: InvoiceLayout,
  ensure: (needed: number) => void,
): void {
  const qrSize = mmToPt(layout.qrSizeMm);
  const block = qr ? qrSize + 28 : 36;
  ensure(block);
  doc.moveDown(0.8);
  const y = doc.y;
  const textWidth = qr ? width - qrSize - 12 : width;
  doc.font(input.fonts.regular).fontSize(9).fillColor('#000000');
  doc.text(
    `Bitte überweisen Sie ${euro(input.grossAmount)} bis zum ${germanDate(input.dueOn)} unter Angabe der Rechnungsnummer ${input.number}.`,
    left,
    y,
    { width: textWidth },
  );
  if (qr) {
    const qrX = mmToPt(layout.contentRightMm) - qrSize;
    doc.image(qr, qrX, y, { width: qrSize, height: qrSize });
    doc
      .font(input.fonts.regular)
      .fontSize(7)
      .text(GIRO_HINT, qrX - 4, y + qrSize + 4, {
        width: qrSize + 8,
        align: 'center',
      });
  }
}

type TableColumn = { x: number; width: number };

const TABLE_GAP_MM = 2;
/** Menge, Einheit, Einzelpreis, USt., Netto. Beschreibung erhält den Rest. Maßstab ist DIN A4. */
const TABLE_FIXED_MM = [14, 15, 19, 9, 19] as const;

type TableColumns = [TableColumn, TableColumn, TableColumn, TableColumn, TableColumn, TableColumn];

/** Feste Spaltenbreiten für DIN A4; nur die Beschreibung nimmt die restliche Tabellenbreite. */
export function columnLayout(left: number, width: number): TableColumns {
  const gap = mmToPt(TABLE_GAP_MM);
  const numeric = TABLE_FIXED_MM.map((value) => mmToPt(value));
  const desc = Math.max(
    0,
    width - numeric.reduce((sum, value) => sum + value, 0) - gap * numeric.length,
  );
  const columns: TableColumn[] = [{ x: left, width: desc }];
  let x = left + desc + gap;
  for (const columnWidth of numeric) {
    columns.push({ x, width: columnWidth });
    x += columnWidth + gap;
  }
  return columns as TableColumns;
}

type UnitLayout = { size: number; height: number; wrap: boolean };

/** Lange Einheiten umbrechen nur zwischen Wörtern oder werden kleiner gezeichnet. */
function unitLayout(doc: PDFKit.PDFDocument, text: string, width: number): UnitLayout {
  const words = text.split(/\s+/).filter((word) => word.length > 0);
  const longest = words.reduce((best, word) => (word.length > best.length ? word : best), '');
  let size = 9;
  doc.fontSize(size);
  while (size > 4 && longest.length > 0 && doc.widthOfString(longest) > width) {
    size -= 0.5;
    doc.fontSize(size);
  }
  const longestFits = longest.length === 0 || doc.widthOfString(longest) <= width;
  const wrap = longestFits && doc.widthOfString(text) > width;
  const height = wrap ? doc.heightOfString(text, { width }) : doc.currentLineHeight();
  doc.fontSize(9);
  return { size, height, wrap };
}

function drawUnit(
  doc: PDFKit.PDFDocument,
  text: string,
  x: number,
  y: number,
  width: number,
  layout: UnitLayout,
): void {
  doc.fontSize(layout.size);
  doc.text(text, x, y, { width, lineBreak: layout.wrap });
  doc.fontSize(9);
}

function euro(amount: string): string {
  return formatEuro(signedCents(amount));
}

function pdfBuffer(
  drawDocument: (doc: PDFKit.PDFDocument) => void,
  pageSize: [number, number],
  autoFirstPage = true,
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocumentKit({
      size: pageSize,
      margin: 0,
      autoFirstPage,
      compress: false,
      info: { Creator: 'Praxisverwaltung', Producer: 'Praxisverwaltung' },
    });
    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
    if (!autoFirstPage) doc.addPage({ size: pageSize, margin: 0 });
    drawDocument(doc);
    doc.end();
  });
}

function displayQuantity(line: PricedLine): string {
  if (line.billingMode === 'time') {
    const value = Number(line.quantity);
    if (Number.isFinite(value)) return value.toFixed(2).replace('.', ',');
  }
  return line.quantity.replace('.', ',');
}

export { HELVETICA_FONTS };
