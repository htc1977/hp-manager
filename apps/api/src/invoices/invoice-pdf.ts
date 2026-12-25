import {
  ADDRESS_LINE_MM,
  CONTENT_LEFT_MM,
  DEFAULT_INVOICE_LAYOUT,
  META_LINE_MM,
  metaColumnOriginMm,
  mmToPt,
  pageSizeMm,
  rowPaddingOf,
  type InvoiceLayout,
  type InvoiceParties,
} from '@hp/shared';
import { PDFDocument } from 'pdf-lib';
import PDFDocumentKit from 'pdfkit';
import QRCode from 'qrcode';
import SVGtoPDF from 'svg-to-pdfkit';
import type { LetterheadFile } from '../admin/letterhead-store';
import {
  HELVETICA_FONTS,
  registerPdfFonts,
  type PdfFontFiles,
  type PdfFonts,
} from '../documents/pdf-fonts';
import { formatEuro, germanDate, type PricedLine } from './invoice-rules';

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
};

type DrawInput = InvoicePdfInput & { layout: InvoiceLayout; fonts: PdfFonts };

/** Visuelle Rechnung. Maße, Format und Briefbogen kommen aus dem gespeicherten Layout. */
export async function renderInvoicePdf(input: InvoicePdfInput): Promise<Buffer> {
  const layout = input.layout ?? DEFAULT_INVOICE_LAYOUT;
  const page = pageSizeMm(layout.pageSize);
  const pageSize: [number, number] = [mmToPt(page.widthMm), mmToPt(page.heightMm)];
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
  const content = await pdfBuffer(
    (doc) => {
      const fonts = registerPdfFonts(doc, input.fontFiles ?? null);
      draw(doc, { ...input, layout, fonts }, qr, {
        first: first === null,
        follow: follow === null,
      });
    },
    pageSize,
    true,
  );
  if (!first && !follow) return content;
  return underlay(content, first, follow, pageSize);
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
  doc.font(fonts.bold).fontSize(12).fillColor('#000000');
  doc.text(input.title, left, doc.y, { width });
  doc.moveDown(0.45);
  drawTableHeader(doc, input, left, width);
  drawTable(doc, input, left, width, ensure);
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

  const meta: Array<[string, string]> = [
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
    contentRightMm: layout.contentRightMm,
  });
  const labelX = mmToPt(Math.max(layout.metaXMm, columns.labelXMm));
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
  doc.font(input.fonts.bold).fontSize(8).fillColor('#000000');
  const columns = columnLayout(doc, input.fonts, left, width);
  const labels: Array<[string, number, number, 'left' | 'right']> = [
    ['Beschreibung', columns[0].x, columns[0].width, 'left'],
    ['Menge', columns[1].x, columns[1].width, 'right'],
    ['Einheit', columns[2].x, columns[2].width, 'left'],
    ['Einzelpreis', columns[3].x, columns[3].width, 'right'],
    ['USt.', columns[4].x, columns[4].width, 'right'],
    ['Netto', columns[5].x, columns[5].width, 'right'],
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
  input: DrawInput,
  left: number,
  width: number,
  ensure: (needed: number) => void,
): void {
  const columns = columnLayout(doc, input.fonts, left, width);
  const pad = mmToPt(rowPaddingOf(input.layout.rowPaddingMm));
  doc.font(input.fonts.regular).fontSize(9);
  input.lines.forEach((line, index) => {
    const textHeight = doc.heightOfString(line.text, { width: columns[0].width });
    ensure(textHeight + pad * 2 + 8);
    const y = doc.y;
    doc.text(line.text, columns[0].x, y + pad, { width: columns[0].width });
    const next = doc.y;
    doc.text(line.quantity, columns[1].x, y + pad, { width: columns[1].width, align: 'right' });
    doc.text(line.unit, columns[2].x, y + pad, { width: columns[2].width });
    doc.text(euro(line.unitPrice), columns[3].x, y + pad, {
      width: columns[3].width,
      align: 'right',
    });
    doc.text(line.vat ? '19 %' : '0 %', columns[4].x, y + pad, {
      width: columns[4].width,
      align: 'right',
    });
    doc.text(euro(line.lineNet), columns[5].x, y + pad, {
      width: columns[5].width,
      align: 'right',
    });
    doc.y = Math.max(next, y + textHeight + pad * 2);
    if (index < input.lines.length - 1) doc.y += 2;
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

/** Spaltenbreiten folgen der Schrift, damit DIN A5 die Beschriftung nicht übereinanderlegt. */
function columnLayout(
  doc: PDFKit.PDFDocument,
  fonts: PdfFonts,
  left: number,
  width: number,
): [TableColumn, TableColumn, TableColumn, TableColumn, TableColumn, TableColumn] {
  const gap = 6;
  doc.font(fonts.bold).fontSize(8);
  const heads = ['Menge', 'Einheit', 'Einzelpreis', 'USt.', 'Netto'];
  const measured = heads.map((label) => doc.widthOfString(label) + 2);
  doc.font(fonts.regular).fontSize(9);
  measured[0] = Math.max(measured[0] ?? 0, doc.widthOfString('9999,999'));
  measured[1] = Math.max(measured[1] ?? 0, doc.widthOfString('Stück'));
  measured[2] = Math.max(measured[2] ?? 0, doc.widthOfString('9.999,99 €'));
  measured[3] = Math.max(measured[3] ?? 0, doc.widthOfString('19 %'));
  measured[4] = Math.max(measured[4] ?? 0, doc.widthOfString('9.999,99 €'));
  const numeric = measured.reduce((sum, value) => sum + value, 0) + gap * measured.length;
  const desc = Math.max(48, width - numeric);
  const scale = desc + numeric > width ? (width - 48) / numeric : 1;
  const widths = measured.map((value) => value * scale);
  const columns: TableColumn[] = [
    {
      x: left,
      width: Math.max(
        48,
        width - widths.reduce((sum, value) => sum + value, 0) - gap * widths.length,
      ),
    },
  ];
  let x = left + (columns[0]?.width ?? 48) + gap;
  for (const columnWidth of widths) {
    columns.push({ x, width: columnWidth });
    x += columnWidth + gap;
  }
  return columns as [TableColumn, TableColumn, TableColumn, TableColumn, TableColumn, TableColumn];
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
  pageSize: [number, number],
): Promise<Buffer> {
  const contentDoc = await PDFDocument.load(content);
  const out = await PDFDocument.create();
  const firstPage = first ? await letterheadPage(first, pageSize) : null;
  const followPage = follow ? await letterheadPage(follow, pageSize) : firstPage;
  const count = contentDoc.getPageCount();
  for (let index = 0; index < count; index += 1) {
    const background = index === 0 ? firstPage : followPage;
    const page = out.addPage(pageSize);
    if (background) {
      const loaded = await PDFDocument.load(background);
      const [bg] = await out.embedPdf(loaded, [0]);
      page.drawPage(bg, { x: 0, y: 0, width: pageSize[0], height: pageSize[1] });
    }
    const [fg] = await out.embedPdf(contentDoc, [index]);
    page.drawPage(fg, { x: 0, y: 0, width: pageSize[0], height: pageSize[1] });
  }
  return Buffer.from(await out.save());
}

async function letterheadPage(file: LetterheadFile, pageSize: [number, number]): Promise<Buffer> {
  if (file.kind === 'pdf') return file.bytes;
  return pdfBuffer(
    (doc) => {
      SVGtoPDF(doc, file.svg, 0, 0, {
        width: doc.page.width,
        height: doc.page.height,
        preserveAspectRatio: 'xMidYMid meet',
        warningCallback: () => undefined,
      });
    },
    pageSize,
    false,
  );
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

export { HELVETICA_FONTS };
