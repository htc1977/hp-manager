import { documentTemplateKindLabel, type DocumentTemplateKind } from '@hp/shared';
import PDFDocument from 'pdfkit';
import { registerPdfFonts, type PdfFontFiles, type PdfFonts } from './pdf-fonts';

export type DocumentPdfInput = {
  practice: {
    name: string;
    street: string;
    postalCode: string;
    city: string;
    email: string;
    phone: string;
  };
  patient: {
    salutation: string;
    name: string;
    street: string;
    houseNumber: string;
    postalCode: string;
    city: string;
  };
  kind: DocumentTemplateKind;
  title: string;
  /** TT.MM.JJJJ */
  date: string;
  body: string;
};

/** PDF mit demselben gezeichneten Briefbogen wie die Rechnung. */
export function renderDocumentPdf(
  input: DocumentPdfInput,
  fontFiles: PdfFontFiles | null = null,
): Promise<Buffer> {
  return pdfBuffer((doc) => {
    const fonts = registerPdfFonts(doc, fontFiles);
    draw(doc, input, fonts);
  });
}

function draw(doc: PDFKit.PDFDocument, input: DocumentPdfInput, fonts: PdfFonts): void {
  const left = doc.page.margins.left;
  const width = doc.page.width - doc.page.margins.right - left;
  drawLetterhead(doc, input.practice, left, width, fonts);
  const address = [
    input.patient.salutation,
    input.patient.name,
    [input.patient.street, input.patient.houseNumber]
      .filter((part) => part.trim().length > 0)
      .join(' '),
    `${input.patient.postalCode} ${input.patient.city}`.trim(),
  ].filter((line) => line.trim().length > 0);
  const addressTop = doc.y;
  doc.font(fonts.regular).fontSize(11);
  for (const line of address) doc.text(line, left, doc.y, { width: width * 0.62 });
  const addressBottom = doc.y;
  doc.font(fonts.regular).fontSize(10);
  doc.text(input.date, left + width * 0.62, addressTop, { width: width * 0.38, align: 'right' });
  doc.text(documentTemplateKindLabel(input.kind), left + width * 0.62, doc.y, {
    width: width * 0.38,
    align: 'right',
  });
  doc.y = Math.max(addressBottom, doc.y) + 18;
  doc.font(fonts.bold).fontSize(14).text(input.title, left, doc.y, { width });
  doc.moveDown(0.7);
  drawBody(doc, input.body, left, width, fonts);
}

function drawLetterhead(
  doc: PDFKit.PDFDocument,
  practice: DocumentPdfInput['practice'],
  left: number,
  width: number,
  fonts: PdfFonts,
): void {
  doc.font(fonts.bold).fontSize(16).text(practice.name, left, 46, { width });
  doc.font(fonts.regular).fontSize(9);
  const contact = [
    practice.street,
    `${practice.postalCode} ${practice.city}`.trim(),
    [practice.phone, practice.email].filter((part) => part.trim().length > 0).join(' · '),
  ].filter((line) => line.trim().length > 0);
  for (const line of contact) doc.text(line, left, doc.y, { width });
  const rule = doc.y + 8;
  doc
    .moveTo(left, rule)
    .lineTo(left + width, rule)
    .lineWidth(0.6)
    .stroke();
  doc.y = rule + 16;
}

function drawBody(
  doc: PDFKit.PDFDocument,
  body: string,
  left: number,
  width: number,
  fonts: PdfFonts,
): void {
  doc.font(fonts.regular).fontSize(11);
  const lines = body.replace(/\r\n/g, '\n').split('\n');
  for (const line of lines) {
    if (line.length === 0) {
      ensureSpace(doc, 14);
      doc.moveDown(0.45);
      continue;
    }
    const height = doc.heightOfString(line, { width });
    ensureSpace(doc, height + 2);
    doc.text(line, left, doc.y, { width });
  }
}

function ensureSpace(doc: PDFKit.PDFDocument, needed: number): void {
  const limit = doc.page.height - doc.page.margins.bottom;
  if (doc.y + needed <= limit) return;
  doc.addPage();
}

/** Liest die gezeichneten Texte. PDFKit legt sie als Hex in den Zeichenfolgen ab. */
export function pdfPlainText(pdf: Buffer): string {
  const raw = pdf.toString('latin1');
  const parts: string[] = [];
  for (const match of raw.matchAll(/<([0-9A-Fa-f]+)>/g)) {
    const hex = match[1] ?? '';
    if (hex.length < 2 || hex.length % 2 !== 0) continue;
    parts.push(Buffer.from(hex, 'hex').toString('latin1'));
  }
  return parts.join('');
}

function pdfBuffer(drawDocument: (doc: PDFKit.PDFDocument) => void): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      margin: 50,
      compress: false,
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
