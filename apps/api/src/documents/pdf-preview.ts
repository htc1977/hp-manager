import { StreamableFile } from '@nestjs/common';
import type PDFKit from 'pdfkit';
import { HELVETICA_FONTS } from './pdf-fonts';

export const PREVIEW_MARK = 'VORSCHAU';

/** Legt den Schriftzug „VORSCHAU“ hinter den Inhalt jeder Seite, ohne den Umbruch zu ändern. */
export function markPreviewPages(doc: PDFKit.PDFDocument): void {
  drawMark(doc);
  doc.on('pageAdded', () => drawMark(doc));
}

function drawMark(doc: PDFKit.PDFDocument): void {
  const { width, height } = doc.page;
  const { x, y } = doc;
  const centerX = width / 2;
  const centerY = height / 2;
  doc.save();
  doc.font(HELVETICA_FONTS.bold).fontSize(100);
  const length = Math.min(Math.hypot(width, height) * 0.7, Math.min(width, height) * 1.15);
  doc.fontSize((100 * length) / doc.widthOfString(PREVIEW_MARK));
  const textWidth = doc.widthOfString(PREVIEW_MARK);
  const angle = (-Math.atan2(height, width) * 180) / Math.PI;
  doc.rotate(angle, { origin: [centerX, centerY] });
  doc
    .fillColor('#c62828')
    .fillOpacity(0.3)
    .text(PREVIEW_MARK, centerX - textWidth / 2, centerY - doc.currentLineHeight() / 2, {
      lineBreak: false,
    });
  doc.restore();
  doc.fillColor('#000000').fillOpacity(1);
  doc.x = x;
  doc.y = y;
}

/** Liefert die Vorschau-PDF direkt aus dem Speicher. */
export function previewFile(pdf: Buffer): StreamableFile {
  return new StreamableFile(pdf, {
    type: 'application/pdf',
    disposition: 'inline; filename="VORSCHAU.pdf"',
  });
}
