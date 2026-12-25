import type PDFKit from 'pdfkit';

export type PdfFontFiles = {
  regular: Buffer;
  bold: Buffer | null;
  italic: Buffer | null;
  boldItalic: Buffer | null;
};

export type PdfFonts = {
  regular: string;
  bold: string;
  italic: string;
  boldItalic: string;
};

/** Standardschrift, solange keine Familie gewählt ist. */
export const HELVETICA_FONTS: PdfFonts = {
  regular: 'Helvetica',
  bold: 'Helvetica-Bold',
  italic: 'Helvetica-Oblique',
  boldItalic: 'Helvetica-BoldOblique',
};

/**
 * Registriert die gewählte Familie. Fehlt ein Schnitt, bleibt der vorhandene
 * Schnitt derselben Familie, wie in OIM.
 */
export function registerPdfFonts(doc: PDFKit.PDFDocument, files: PdfFontFiles | null): PdfFonts {
  if (!files) return HELVETICA_FONTS;
  const regular = registerFace(doc, 'PracticeSans', files.regular);
  const bold = files.bold ? registerFace(doc, 'PracticeSans-Bold', files.bold) : regular;
  const italic = files.italic ? registerFace(doc, 'PracticeSans-Italic', files.italic) : regular;
  const boldItalic = files.boldItalic
    ? registerFace(doc, 'PracticeSans-BoldItalic', files.boldItalic)
    : bold !== regular
      ? bold
      : italic;
  return { regular, bold, italic, boldItalic };
}

function registerFace(doc: PDFKit.PDFDocument, name: string, bytes: Buffer): string {
  doc.registerFont(name, bytes);
  return name;
}
