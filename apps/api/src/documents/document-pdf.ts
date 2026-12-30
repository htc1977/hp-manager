import {
  documentPageSizeMm,
  documentTemplateKindLabel,
  mmToPt,
  spacingOf,
  type DocumentSpacing,
  type DocumentTemplateKind,
} from '@hp/shared';
import PDFDocument from 'pdfkit';
import type { LetterheadFile } from '../admin/letterhead-store';
import { registerPdfFonts, type PdfFontFiles, type PdfFonts } from './pdf-fonts';
import { markPreviewPages } from './pdf-preview';
import { underlayLetterhead } from './pdf-underlay';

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
  pageSize?: { widthMm: number; heightMm: number };
  letterheadFirst?: LetterheadFile | null;
  letterheadFollow?: LetterheadFile | null;
  spacing?: Partial<DocumentSpacing> | null;
  preview?: boolean;
};

/** PDF mit Briefpapier der Art oder dem gezeichneten Briefbogen aus den Praxisdaten. */
export async function renderDocumentPdf(
  input: DocumentPdfInput,
  fontFiles: PdfFontFiles | null = null,
): Promise<Buffer> {
  const page = input.pageSize ?? documentPageSizeMm({ pageSize: 'a4' });
  const pageSize: [number, number] = [mmToPt(page.widthMm), mmToPt(page.heightMm)];
  const first = input.letterheadFirst ?? null;
  const follow = input.letterheadFollow ?? first;
  const content = await pdfBuffer((doc) => {
    const fonts = registerPdfFonts(doc, fontFiles);
    if (input.preview) markPreviewPages(doc);
    draw(doc, input, fonts, page, first === null, spacingOf(input.spacing, page));
  }, pageSize);
  if (!first && !follow) return content;
  return underlayLetterhead(content, first, follow, pageSize);
}

function draw(
  doc: PDFKit.PDFDocument,
  input: DocumentPdfInput,
  fonts: PdfFonts,
  page: { widthMm: number; heightMm: number },
  generatedLetterhead: boolean,
  spacing: DocumentSpacing,
): void {
  const left = mmToPt(spacing.marginLeftMm);
  const right = mmToPt(spacing.marginRightMm);
  const width = doc.page.width - left - right;
  const top = mmToPt(spacing.contentTopFirstMm);
  if (generatedLetterhead) {
    drawLetterhead(doc, input.practice, left, width, fonts, mmToPt(spacing.marginLeftMm));
    doc.y = Math.max(doc.y, top);
  } else {
    doc.y = top;
  }
  const address = [
    input.patient.salutation,
    input.patient.name,
    [input.patient.street, input.patient.houseNumber]
      .filter((part) => part.trim().length > 0)
      .join(' '),
    `${input.patient.postalCode} ${input.patient.city}`.trim(),
  ].filter((line) => line.trim().length > 0);
  const addressTop = doc.y;
  doc.font(fonts.regular).fontSize(page.widthMm < 160 ? 10 : 11);
  for (const line of address) doc.text(line, left, doc.y, { width: width * 0.62 });
  const addressBottom = doc.y;
  doc.font(fonts.regular).fontSize(page.widthMm < 160 ? 9 : 10);
  doc.text(input.date, left + width * 0.62, addressTop, { width: width * 0.38, align: 'right' });
  doc.text(documentTemplateKindLabel(input.kind), left + width * 0.62, doc.y, {
    width: width * 0.38,
    align: 'right',
  });
  doc.y = Math.max(addressBottom, doc.y) + 18;
  doc
    .font(fonts.bold)
    .fontSize(page.widthMm < 160 ? 12 : 14)
    .text(input.title, left, doc.y, {
      width,
    });
  doc.moveDown(0.7);
  drawBody(doc, input.body, left, width, fonts, spacing, generatedLetterhead, page);
}

function drawLetterhead(
  doc: PDFKit.PDFDocument,
  practice: DocumentPdfInput['practice'],
  left: number,
  width: number,
  fonts: PdfFonts,
  margin: number,
): void {
  doc.font(fonts.bold).fontSize(16).text(practice.name, left, margin, { width });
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
  spacing: DocumentSpacing,
  generatedLetterhead: boolean,
  page: { widthMm: number; heightMm: number },
): void {
  doc.font(fonts.regular).fontSize(page.widthMm < 160 ? 10 : 11);
  const lines = body.replace(/\r\n/g, '\n').split('\n');
  let pageNumber = 1;
  for (const line of lines) {
    if (line.length === 0) {
      pageNumber = ensureSpace(doc, 14, spacing, generatedLetterhead, pageNumber);
      doc.moveDown(0.45);
      continue;
    }
    const height = doc.heightOfString(line, { width });
    pageNumber = ensureSpace(doc, height + 2, spacing, generatedLetterhead, pageNumber);
    doc.text(line, left, doc.y, { width });
  }
}

function ensureSpace(
  doc: PDFKit.PDFDocument,
  needed: number,
  spacing: DocumentSpacing,
  generatedLetterhead: boolean,
  pageNumber: number,
): number {
  const bottom = mmToPt(pageNumber === 1 ? spacing.bottomGapFirstMm : spacing.bottomGapFollowMm);
  const limit = doc.page.height - bottom;
  if (doc.y + needed <= limit) return pageNumber;
  doc.addPage({ size: [doc.page.width, doc.page.height], margin: 0 });
  const followTop = mmToPt(spacing.contentTopFollowMm);
  doc.y = generatedLetterhead ? Math.max(mmToPt(spacing.marginLeftMm), followTop) : followTop;
  return pageNumber + 1;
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

function pdfBuffer(
  drawDocument: (doc: PDFKit.PDFDocument) => void,
  pageSize: [number, number],
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: pageSize,
      margin: 0,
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
