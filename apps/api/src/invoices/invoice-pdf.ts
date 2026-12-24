import type { InvoiceParties } from '@hp/shared';
import PDFDocument from 'pdfkit';
import QRCode from 'qrcode';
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
};

/** Visuelle Rechnung. Der Briefbogen entsteht aus den Praxisdaten. */
export async function renderInvoicePdf(input: InvoicePdfInput): Promise<Buffer> {
  const qr = input.giroText
    ? await QRCode.toBuffer(input.giroText, {
        errorCorrectionLevel: 'M',
        margin: 0,
        width: 280,
        color: { dark: '#000000', light: '#ffffff' },
      })
    : null;
  return pdfBuffer((doc) => draw(doc, input, qr));
}

function draw(doc: PDFKit.PDFDocument, input: InvoicePdfInput, qr: Buffer | null): void {
  const left = doc.page.margins.left;
  const right = doc.page.width - doc.page.margins.right;
  const width = right - left;
  drawLetterhead(doc, input.parties, input.vatId, left, width, input.logoPng ?? null);
  const patient = input.parties.patient;
  doc.moveDown(1.2);
  doc.font('Helvetica').fontSize(10);
  const address = [
    patient.salutation,
    patient.name,
    [patient.street, patient.houseNumber].filter(Boolean).join(' '),
    `${patient.postalCode} ${patient.city}`.trim(),
  ].filter((line) => line.trim().length > 0);
  const addressTop = doc.y;
  for (const line of address) doc.text(line, left, doc.y, { width: width * 0.55 });
  const meta = [
    `Rechnung ${input.number}`,
    `Datum ${germanDate(input.issuedOn)}`,
    `Fällig ${germanDate(input.dueOn)}`,
  ];
  let metaY = addressTop;
  doc.font('Helvetica-Bold').fontSize(11);
  for (const line of meta) {
    doc.text(line, left + width * 0.55, metaY, { width: width * 0.45, align: 'right' });
    metaY = doc.y;
  }
  doc.y = Math.max(doc.y, metaY) + 16;
  doc.font('Helvetica-Bold').fontSize(13).text(input.title, left, doc.y, { width });
  doc.moveDown(0.6);
  drawTable(doc, input.lines, left, width);
  drawTotals(doc, input, left, width);
  if (input.taxNote) {
    doc.moveDown(0.6);
    doc
      .font('Helvetica')
      .fontSize(9)
      .fillColor('#333333')
      .text(input.taxNote, left, doc.y, { width });
    doc.fillColor('#000000');
  }
  drawPayment(doc, input, qr, left, width);
}

function drawLetterhead(
  doc: PDFKit.PDFDocument,
  parties: InvoiceParties,
  vatId: string,
  left: number,
  width: number,
  logoPng: Buffer | null,
): void {
  const practice = parties.practice;
  let textWidth = width;
  if (logoPng) {
    try {
      doc.image(logoPng, left, 40, { fit: [120, 48] });
      textWidth = width;
    } catch {
      // Ein unlesbares Logo lässt den Briefbogen bei den Praxisdaten.
    }
  }
  const textTop = logoPng ? 96 : 46;
  doc.font('Helvetica-Bold').fontSize(16).text(practice.name, left, textTop, { width: textWidth });
  doc.font('Helvetica').fontSize(9);
  const contact = [
    practice.street,
    `${practice.postalCode} ${practice.city}`.trim(),
    [practice.phone, practice.email].filter(Boolean).join(' · '),
    vatId ? `USt-IdNr. ${vatId}` : '',
  ].filter((line) => line.trim().length > 0);
  for (const line of contact) doc.text(line, left, doc.y, { width });
  const rule = doc.y + 8;
  doc
    .moveTo(left, rule)
    .lineTo(left + width, rule)
    .lineWidth(0.6)
    .stroke();
  doc.y = rule + 14;
}

function drawTable(
  doc: PDFKit.PDFDocument,
  lines: PricedLine[],
  left: number,
  width: number,
): void {
  const columns = [0, 0.46, 0.58, 0.68, 0.8, 0.88].map((share) => left + width * share);
  const header = () => {
    ensureSpace(doc, 28);
    const y = doc.y;
    doc.font('Helvetica-Bold').fontSize(8);
    const labels: Array<[string, number, number]> = [
      ['Beschreibung', columns[0] ?? left, (columns[1] ?? left) - (columns[0] ?? left) - 6],
      ['Menge', columns[1] ?? left, 48],
      ['Einheit', columns[2] ?? left, 46],
      ['Einzelpreis', columns[3] ?? left, 62],
      ['USt.', columns[4] ?? left, 36],
      ['Netto', columns[5] ?? left, width - ((columns[5] ?? left) - left)],
    ];
    for (const [label, x, cell] of labels) doc.text(label, x, y, { width: cell });
    doc.moveDown(0.2);
    const lineY = doc.y;
    doc
      .moveTo(left, lineY)
      .lineTo(left + width, lineY)
      .stroke();
    doc.y = lineY + 4;
  };
  header();
  doc.font('Helvetica').fontSize(9);
  lines.forEach((line, index) => {
    const textHeight = doc.heightOfString(line.text, { width: (columns[1] ?? left) - left - 6 });
    if (!ensureSpace(doc, textHeight + 14)) header();
    const y = doc.y;
    doc.text(line.text, columns[0], y, { width: (columns[1] ?? left) - left - 6 });
    const next = doc.y;
    doc.text(line.quantity, columns[1], y, { width: 46 });
    doc.text(line.unit, columns[2], y, { width: 44 });
    doc.text(euro(line.unitPrice), columns[3], y, { width: 60, align: 'right' });
    doc.text(line.vat ? '19 %' : '0 %', columns[4], y, { width: 34, align: 'right' });
    doc.text(euro(line.lineNet), columns[5], y, {
      width: left + width - (columns[5] ?? left),
      align: 'right',
    });
    doc.y = Math.max(next, y + 14);
    if (index < lines.length - 1) doc.moveDown(0.25);
  });
}

function drawTotals(
  doc: PDFKit.PDFDocument,
  input: InvoicePdfInput,
  left: number,
  width: number,
): void {
  ensureSpace(doc, 78);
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
): void {
  const block = 130;
  if (!ensureSpace(doc, block)) {
    /* neue Seite */
  }
  doc.moveDown(0.8);
  const y = doc.y;
  const textWidth = qr ? width - 130 : width;
  doc.font('Helvetica').fontSize(9);
  doc.text(
    `Bitte überweisen Sie ${euro(input.grossAmount)} bis zum ${germanDate(input.dueOn)} unter Angabe der Rechnungsnummer ${input.number}.`,
    left,
    y,
    { width: textWidth },
  );
  if (qr) {
    doc.image(qr, left + width - 108, y, { width: 96, height: 96 });
    doc
      .font('Helvetica')
      .fontSize(7)
      .text(GIRO_HINT, left + width - 112, y + 100, {
        width: 108,
        align: 'center',
      });
  }
}

function euro(amount: string): string {
  const [whole, fraction = '00'] = amount.split('.');
  const cents = BigInt(whole || '0') * 100n + BigInt(fraction.padEnd(2, '0').slice(0, 2));
  return formatEuro(cents);
}

function ensureSpace(doc: PDFKit.PDFDocument, needed: number): boolean {
  const limit = doc.page.height - doc.page.margins.bottom;
  if (doc.y + needed <= limit) return true;
  doc.addPage();
  return false;
}

function pdfBuffer(drawDocument: (doc: PDFKit.PDFDocument) => void): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      margin: 50,
      info: { Creator: 'Praxisverwaltung', Producer: 'Praxisverwaltung' },
    });
    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
    drawDocument(doc);
    doc.end();
  });
}
