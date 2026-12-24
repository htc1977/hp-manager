import {
  ADDRESS_LINE_MM,
  CONTENT_LEFT_MM,
  DEFAULT_INVOICE_LAYOUT,
  META_LINE_MM,
  PAGE_HEIGHT_MM,
  PAGE_WIDTH_MM,
  metaColumnOriginMm,
  mmToPt,
  rowPaddingOf,
  type InvoiceLayout,
  type InvoiceParties,
} from '@hp/shared';
import { PDFDocument } from 'pdf-lib';
import PDFDocumentKit from 'pdfkit';
import QRCode from 'qrcode';
import SVGtoPDF from 'svg-to-pdfkit';
import type { LetterheadFile } from '../admin/letterhead-store';
import { formatEuro, germanDate, type PricedLine } from './invoice-rules';

const GIRO_HINT =
  'GiroCode für die Überweisung. Mit der Banking-App scannen, Betrag und Verwendungszweck werden übernommen.';

const PAGE_WIDTH = mmToPt(PAGE_WIDTH_MM);
const PAGE_HEIGHT = mmToPt(PAGE_HEIGHT_MM);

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
};

/** Visuelle Rechnung. Maße und Briefbogen kommen aus dem gespeicherten Layout. */
export async function renderInvoicePdf(input: InvoicePdfInput): Promise<Buffer> {
  const layout = input.layout ?? DEFAULT_INVOICE_LAYOUT;
  const qr = input.giroText
    ? await QRCode.toBuffer(input.giroText, {
        errorCorrectionLevel: 'M',
        margin: 0,
        width: 280,
        color: { dark: '#000000', light: '#ffffff' },
      })
    : null;
  const first = input.letterheadFirst ?? null;
  const follow = input.letterheadFollow ?? first;
  const content = await pdfBuffer((doc) =>
    draw(doc, { ...input, layout }, qr, { first: first === null, follow: follow === null }),
  );
  if (!first && !follow) return content;
  return underlay(content, first, follow);
}

function draw(
  doc: PDFKit.PDFDocument,
  input: InvoicePdfInput & { layout: InvoiceLayout },
  qr: Buffer | null,
  generated: { first: boolean; follow: boolean },
): void {
  const layout = input.layout;
  const left = mmToPt(CONTENT_LEFT_MM);
  const right = mmToPt(layout.contentRightMm);
  const width = right - left;
  let page = 1;

  const bottom = () =>
    mmToPt(PAGE_HEIGHT_MM - (page === 1 ? layout.bottomGapFirstMm : layout.bottomGapFollowMm));

  const startPage = () => {
    if (page === 1) {
      if (generated.first) {
        drawLetterhead(doc, input.parties, input.vatId, left, width, input.logoPng ?? null, false);
      }
      drawHead(doc, input, layout);
    } else {
      doc.addPage({ size: 'A4', margin: 0 });
      if (generated.follow) {
        drawLetterhead(doc, input.parties, input.vatId, left, width, input.logoPng ?? null, true);
      }
      drawPageNumber(doc, layout, page);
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
  doc.font('Helvetica-Bold').fontSize(12).fillColor('#000000');
  doc.text(input.title, left, doc.y, { width });
  doc.moveDown(0.45);
  drawTableHeader(doc, input, left, width);
  drawTable(doc, input, left, width, ensure);
  drawTotals(doc, input, left, width, ensure);
  if (input.taxNote) {
    ensure(28);
    doc.moveDown(0.4);
    doc
      .font('Helvetica')
      .fontSize(9)
      .fillColor('#333333')
      .text(input.taxNote, left, doc.y, { width });
    doc.fillColor('#000000');
  }
  drawPayment(doc, input, qr, left, width, layout, ensure);
}

function drawLetterhead(
  doc: PDFKit.PDFDocument,
  parties: InvoiceParties,
  vatId: string,
  left: number,
  width: number,
  logoPng: Buffer | null,
  compact: boolean,
): void {
  const practice = parties.practice;
  if (compact) {
    doc.font('Helvetica-Bold').fontSize(10).text(practice.name, left, mmToPt(12), { width });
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
  doc.font('Helvetica-Bold').fontSize(16).text(practice.name, left, textTop, { width });
  doc.font('Helvetica').fontSize(9);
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

function drawHead(doc: PDFKit.PDFDocument, input: InvoicePdfInput, layout: InvoiceLayout): void {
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
  doc.font('Helvetica').fontSize(9).fillColor('#000000');
  for (const line of address) {
    doc.text(line, x + inset, lineY, { width: boxWidth - inset * 2, lineBreak: false });
    lineY += mmToPt(ADDRESS_LINE_MM);
  }
  doc.restore();

  const meta: Array<[string, string]> = [
    ['Rechnung', input.number],
    ['Datum', germanDate(input.issuedOn)],
    ['Fällig', germanDate(input.dueOn)],
  ];
  doc.font('Helvetica').fontSize(8);
  let labelWidth = 0;
  let valueWidth = 0;
  for (const [label, value] of meta) {
    labelWidth = Math.max(labelWidth, doc.widthOfString(label));
    doc.font('Helvetica-Bold');
    valueWidth = Math.max(valueWidth, doc.widthOfString(value));
    doc.font('Helvetica');
  }
  const columns = metaColumnOriginMm({
    labelWidthMm: labelWidth / (72 / 25.4),
    valueWidthMm: valueWidth / (72 / 25.4),
    contentRightMm: layout.contentRightMm,
  });
  const labelX = mmToPt(Math.max(layout.metaXMm, columns.labelXMm));
  const valueX = mmToPt(columns.valueXMm);
  let metaY = mmToPt(layout.metaYMm);
  for (const [label, value] of meta) {
    doc
      .font('Helvetica')
      .fontSize(8)
      .text(label, labelX, metaY, {
        width: labelWidth + 1,
        lineBreak: false,
      });
    doc
      .font('Helvetica-Bold')
      .fontSize(8)
      .text(value, valueX, metaY, {
        width: valueWidth + 1,
        align: 'right',
        lineBreak: false,
      });
    metaY += mmToPt(META_LINE_MM);
  }
}

function drawPageNumber(doc: PDFKit.PDFDocument, layout: InvoiceLayout, page: number): void {
  doc
    .font('Helvetica')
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
  input: InvoicePdfInput & { layout: InvoiceLayout },
  left: number,
  width: number,
): void {
  const pad = mmToPt(rowPaddingOf(input.layout.rowPaddingMm));
  const y = doc.y;
  doc.font('Helvetica-Bold').fontSize(8).fillColor('#000000');
  const columns = columnXs(left, width);
  const labels: Array<[string, number, number, 'left' | 'right']> = [
    ['Beschreibung', columns[0], columns[1] - columns[0] - 6, 'left'],
    ['Menge', columns[1], 48, 'right'],
    ['Einheit', columns[2], 46, 'left'],
    ['Einzelpreis', columns[3], 62, 'right'],
    ['USt.', columns[4], 36, 'right'],
    ['Netto', columns[5], left + width - columns[5], 'right'],
  ];
  for (const [label, x, cell, align] of labels) {
    doc.text(label, x, y + pad, { width: cell, align });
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
  input: InvoicePdfInput & { layout: InvoiceLayout },
  left: number,
  width: number,
  ensure: (needed: number) => void,
): void {
  const columns = columnXs(left, width);
  const pad = mmToPt(rowPaddingOf(input.layout.rowPaddingMm));
  doc.font('Helvetica').fontSize(9);
  input.lines.forEach((line, index) => {
    const textHeight = doc.heightOfString(line.text, { width: columns[1] - left - 6 });
    ensure(textHeight + pad * 2 + 8);
    const y = doc.y;
    doc.text(line.text, columns[0], y + pad, { width: columns[1] - left - 6 });
    const next = doc.y;
    doc.text(line.quantity, columns[1], y + pad, { width: 46, align: 'right' });
    doc.text(line.unit, columns[2], y + pad, { width: 44 });
    doc.text(euro(line.unitPrice), columns[3], y + pad, { width: 60, align: 'right' });
    doc.text(line.vat ? '19 %' : '0 %', columns[4], y + pad, { width: 34, align: 'right' });
    doc.text(euro(line.lineNet), columns[5], y + pad, {
      width: left + width - columns[5],
      align: 'right',
    });
    doc.y = Math.max(next, y + textHeight + pad * 2);
    if (index < input.lines.length - 1) doc.y += 2;
  });
}

function drawTotals(
  doc: PDFKit.PDFDocument,
  input: InvoicePdfInput,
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
    doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(bold ? 11 : 9);
    doc.text(label, left + width * 0.45, y, { width: width * 0.28 });
    doc.text(value, left + width * 0.73, y, { width: width * 0.27, align: 'right' });
    doc.y = y + (bold ? 16 : 13);
  }
}

function drawPayment(
  doc: PDFKit.PDFDocument,
  input: InvoicePdfInput,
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
  doc.font('Helvetica').fontSize(9).fillColor('#000000');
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
      .font('Helvetica')
      .fontSize(7)
      .text(GIRO_HINT, qrX - 4, y + qrSize + 4, {
        width: qrSize + 8,
        align: 'center',
      });
  }
}

function columnXs(left: number, width: number): [number, number, number, number, number, number] {
  return [
    left,
    left + width * 0.46,
    left + width * 0.58,
    left + width * 0.68,
    left + width * 0.8,
    left + width * 0.88,
  ];
}

function euro(amount: string): string {
  const [whole, fraction = '00'] = amount.split('.');
  const cents = BigInt(whole || '0') * 100n + BigInt(fraction.padEnd(2, '0').slice(0, 2));
  return formatEuro(cents);
}

async function underlay(
  content: Buffer,
  first: LetterheadFile | null,
  follow: LetterheadFile | null,
): Promise<Buffer> {
  const contentDoc = await PDFDocument.load(content);
  const out = await PDFDocument.create();
  const firstPage = first ? await letterheadPage(first) : null;
  const followPage = follow ? await letterheadPage(follow) : firstPage;
  const count = contentDoc.getPageCount();
  for (let index = 0; index < count; index += 1) {
    const background = index === 0 ? firstPage : followPage;
    const page = out.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
    if (background) {
      const loaded = await PDFDocument.load(background);
      const [bg] = await out.embedPdf(loaded, [0]);
      page.drawPage(bg, { x: 0, y: 0, width: PAGE_WIDTH, height: PAGE_HEIGHT });
    }
    const [fg] = await out.embedPdf(contentDoc, [index]);
    page.drawPage(fg, { x: 0, y: 0, width: PAGE_WIDTH, height: PAGE_HEIGHT });
  }
  return Buffer.from(await out.save());
}

async function letterheadPage(file: LetterheadFile): Promise<Buffer> {
  if (file.kind === 'pdf') return file.bytes;
  return pdfBuffer((doc) => {
    SVGtoPDF(doc, file.svg, 0, 0, {
      width: doc.page.width,
      height: doc.page.height,
      preserveAspectRatio: 'xMidYMid meet',
      warningCallback: () => undefined,
    });
  }, false);
}

function pdfBuffer(
  drawDocument: (doc: PDFKit.PDFDocument) => void,
  autoFirstPage = true,
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocumentKit({
      size: 'A4',
      margin: 0,
      autoFirstPage,
      compress: false,
      info: { Creator: 'Praxisverwaltung', Producer: 'Praxisverwaltung' },
    });
    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
    if (!autoFirstPage) doc.addPage({ size: 'A4', margin: 0 });
    drawDocument(doc);
    doc.end();
  });
}
