import { PDFDocument } from 'pdf-lib';
import PDFDocumentKit from 'pdfkit';
import SVGtoPDF from 'svg-to-pdfkit';
import type { LetterheadFile } from '../admin/letterhead-store';

/** Legt den Briefbogen unter jede Seite. Folgeseiten nutzen ihren Bogen, sonst den der ersten. */
export async function underlayLetterhead(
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
  return pdfPageBuffer((doc) => {
    SVGtoPDF(doc, file.svg, 0, 0, {
      width: doc.page.width,
      height: doc.page.height,
      preserveAspectRatio: 'xMidYMid meet',
      warningCallback: () => undefined,
    });
  }, pageSize);
}

function pdfPageBuffer(
  drawDocument: (doc: PDFKit.PDFDocument) => void,
  pageSize: [number, number],
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocumentKit({
      size: pageSize,
      margin: 0,
      autoFirstPage: false,
      compress: false,
      info: { Creator: 'Praxisverwaltung', Producer: 'Praxisverwaltung' },
    });
    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
    doc.addPage({ size: pageSize, margin: 0 });
    drawDocument(doc);
    doc.end();
  });
}
