import {
  defaultDocumentLayout,
  reusesFirstLetterhead,
  documentAddressLineMm,
  documentAddressLines,
  documentAddressPt,
  documentBlocks,
  documentDateLines,
  documentLayoutOf,
  documentPageNumberText,
  documentPageSizeMm,
  documentPatientLines,
  documentShowsPageNumber,
  documentTypography,
  mmToPt,
  type DocumentBox,
  type DocumentLayout,
  type DocumentPatient,
  type DocumentSpacing,
  type DocumentTemplateKind,
} from '@hp/shared';
import PDFDocument from 'pdfkit';
import type { LetterheadFile } from '../admin/letterhead-store';
import { drawMarkdown, layoutMarkdown } from '../markdown/markdown-pdf';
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
  patient: DocumentPatient;
  kind: DocumentTemplateKind;
  title: string;
  /** TT.MM.JJJJ */
  date: string;
  body: string;
  /** Ob `body` Markdown ist. Ohne Angabe bleibt er reiner Text. */
  bodyMarkdown?: boolean;
  pageSize?: { widthMm: number; heightMm: number };
  letterheadFirst?: LetterheadFile | null;
  letterheadFollow?: LetterheadFile | null;
  spacing?: Partial<DocumentLayout> | null;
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
  const layout = input.spacing
    ? documentLayoutOf(input.kind, page, input.spacing)
    : defaultDocumentLayout(
        input.kind,
        page,
        undefined,
        reusesFirstLetterhead(first, input.letterheadFollow),
      );
  const content = await pdfBuffer((doc) => {
    const fonts = registerPdfFonts(doc, fontFiles);
    if (input.preview) markPreviewPages(doc);
    draw(doc, input, fonts, page, first === null, layout);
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
  layout: DocumentLayout,
): void {
  const left = mmToPt(layout.marginLeftMm);
  const right = mmToPt(layout.marginRightMm);
  const width = doc.page.width - left - right;
  const type = documentTypography(page);
  const blocks = documentBlocks(layout, page);
  if (generatedLetterhead) drawLetterhead(doc, input.practice, left, width, fonts, left);
  doc.font(fonts.regular);
  if (blocks.address) {
    drawLines(doc, blocks.address, documentAddressLines(input.patient), {
      size: documentAddressPt(layout, page),
      lineMm: documentAddressLineMm(layout, page),
    });
  }
  if (blocks.patient) {
    drawLines(doc, blocks.patient, documentPatientLines(input.patient), {
      size: type.bodyPt,
      lineMm: type.bodyLineMm,
    });
  }
  if (blocks.date) {
    drawLines(doc, blocks.date, documentDateLines(layout, input.kind, input.date), {
      size: type.datePt,
      lineMm: type.dateLineMm,
      alignRight: true,
    });
  }
  doc
    .font(fonts.bold)
    .fontSize(type.titlePt)
    .text(input.title, left, mmToPt(layout.contentTopFirstMm), { width });
  doc.moveDown(0.7);
  const drawContent = input.bodyMarkdown ? drawMarkdownBody : drawBody;
  drawContent(doc, input.body, left, width, fonts, layout, generatedLetterhead, page);

  const range = doc.bufferedPageRange();
  if (blocks.pageNumber && documentShowsPageNumber(layout.pageNumberMode, range.count)) {
    doc.font(fonts.regular);
    for (let index = 0; index < range.count; index += 1) {
      doc.switchToPage(range.start + index);
      drawLines(doc, blocks.pageNumber, [documentPageNumberText(index + 1, range.count)], {
        size: type.pageNumberPt,
        lineMm: type.pageNumberLineMm,
      });
    }
  }
}

/** Zeichnet einzeilige Einträge in ihre Fläche. Zu lange Zeilen werden verkleinert. */
function drawLines(
  doc: PDFKit.PDFDocument,
  box: DocumentBox,
  lines: string[],
  style: { size: number; lineMm: number; alignRight?: boolean },
): void {
  const width = mmToPt(box.widthMm);
  lines.forEach((raw, index) => {
    const line = raw.replace(/\s+/g, ' ').trim();
    doc.fontSize(style.size);
    const natural = doc.widthOfString(line);
    if (natural > width) doc.fontSize((style.size * width) / natural);
    const x = mmToPt(box.xMm) + (style.alignRight ? width - doc.widthOfString(line) : 0);
    doc.text(line, x, mmToPt(box.yMm + index * style.lineMm), { lineBreak: false });
  });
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
  const size = documentTypography(page).bodyPt;
  doc.font(fonts.regular).fontSize(size);
  const lines = body.replace(/\r\n/g, '\n').split('\n');
  let pageNumber = 1;
  for (const line of lines) {
    // Der Vorschau-Schriftzug stellt auf neuen Seiten die Schrift um.
    doc.font(fonts.regular).fontSize(size);
    if (line.length === 0) {
      pageNumber = ensureSpace(doc, 14, spacing, generatedLetterhead, pageNumber);
      doc.moveDown(0.45);
      continue;
    }
    const height = doc.heightOfString(line, { width });
    pageNumber = ensureSpace(doc, height + 2, spacing, generatedLetterhead, pageNumber);
    doc.font(fonts.regular).fontSize(size).text(line, left, doc.y, { width });
  }
}

/** Überschriften bleiben höchstens so groß wie der Titel. */
function headingScale(bodyPt: number, titlePt: number): number[] {
  const range = Math.max(0, titlePt / bodyPt - 1);
  return [1, 0.6, 0.3].map((share) => 1 + range * share);
}

/** Formatierter Text im selben Inhaltsbereich wie reiner Text, Zeile für Zeile über alle Seiten. */
function drawMarkdownBody(
  doc: PDFKit.PDFDocument,
  body: string,
  left: number,
  width: number,
  fonts: PdfFonts,
  spacing: DocumentSpacing,
  generatedLetterhead: boolean,
  page: { widthMm: number; heightMm: number },
): void {
  const type = documentTypography(page);
  doc.font(fonts.regular).fontSize(type.bodyPt);
  const start = doc.y;
  const layout = layoutMarkdown(doc, body, {
    fonts,
    fontSize: type.bodyPt,
    width,
    // Derselbe Abstand wie eine Leerzeile in reinem Text.
    paragraphGap: doc.currentLineHeight(true) * 0.45,
    headingScale: headingScale(type.bodyPt, type.titlePt),
  });
  let pageNumber = 1;
  drawMarkdown(doc, layout, {
    x: left,
    y: start,
    bottom: () =>
      doc.page.height -
      mmToPt(pageNumber === 1 ? spacing.bottomGapFirstMm : spacing.bottomGapFollowMm),
    newPage: () => {
      pageNumber = ensureSpace(
        doc,
        Number.POSITIVE_INFINITY,
        spacing,
        generatedLetterhead,
        pageNumber,
      );
      return doc.y;
    },
  });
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
      bufferPages: true,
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
