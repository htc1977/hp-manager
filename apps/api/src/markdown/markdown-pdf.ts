import type PDFKit from 'pdfkit';
import type { PdfFonts } from '../documents/pdf-fonts';
import { parseMarkdown, type MarkdownBlock, type MarkdownRun } from './markdown';

export type MarkdownPdfStyle = {
  fonts: PdfFonts;
  fontSize: number;
  /** Breite der Textspalte in Punkt. */
  width: number;
  /** Abstand zwischen Absätzen in Punkt. */
  paragraphGap?: number;
  /** Abstand zwischen Listenpunkten in Punkt. */
  itemGap?: number;
  /** Zusätzlicher Zeilenabstand in Punkt. */
  lineGap?: number;
  /** Faktor der Schriftgröße je Überschriftenebene. */
  headingScale?: readonly number[];
};

type Segment = { text: string; font: string; x: number };

export type MarkdownPdfLine = {
  segments: Segment[];
  fontSize: number;
  height: number;
  /** Abstand vor der Zeile. Am Seitenanfang entfällt er. */
  gap: number;
  /** Diese Zeile soll mit der folgenden auf derselben Seite stehen. */
  keepWithNext: boolean;
};

export type MarkdownPdfLayout = { lines: MarkdownPdfLine[]; height: number };

/** Seitenrahmen, in den der Text fließt. */
export type MarkdownPdfFrame = {
  x: number;
  y: number;
  /** Unterkante des Inhalts auf der aktuellen Seite. */
  bottom: () => number;
  /** Beginnt eine neue Seite und liefert die Oberkante dort. */
  newPage: () => number;
};

const HEADING_SCALE = [1.4, 1.25, 1.1, 1, 1, 1];

/** Bricht Markdown in fertig gesetzte Zeilen um. */
export function layoutMarkdown(
  doc: PDFKit.PDFDocument,
  markdown: string | MarkdownBlock[],
  style: MarkdownPdfStyle,
): MarkdownPdfLayout {
  const blocks = typeof markdown === 'string' ? parseMarkdown(markdown) : markdown;
  const { fonts, fontSize } = style;
  const width = Math.max(style.width, fontSize * 2);
  const paragraphGap = style.paragraphGap ?? fontSize * 0.5;
  const itemGap = style.itemGap ?? fontSize * 0.15;
  const lineGap = style.lineGap ?? 0;
  const scale = style.headingScale ?? HEADING_SCALE;

  let currentFont = '';
  let currentSize = 0;
  const use = (font: string, size: number) => {
    if (font !== currentFont) doc.font((currentFont = font));
    if (size !== currentSize) doc.fontSize((currentSize = size));
  };
  const cache = new Map<string, number>();
  const measure = (text: string, font: string, size: number) => {
    const key = `${font}|${size}|${text}`;
    let value = cache.get(key);
    if (value === undefined) {
      use(font, size);
      value = doc.widthOfString(text);
      cache.set(key, value);
    }
    return value;
  };
  const fontOf = (run: MarkdownRun) =>
    run.bold
      ? run.italic
        ? fonts.boldItalic
        : fonts.bold
      : run.italic
        ? fonts.italic
        : fonts.regular;

  // Einzug je Listenebene, begrenzt, damit in schmalen Spalten Platz für Text bleibt.
  const widest = blocks.reduce(
    (max, block) =>
      block.marker ? Math.max(max, measure(block.marker, fonts.regular, fontSize)) : max,
    0,
  );
  const indent = Math.min(Math.max(fontSize * 1.3, widest + fontSize * 0.5), width * 0.3);

  const lines: MarkdownPdfLine[] = [];
  for (const block of blocks) {
    const size = block.heading > 0 ? fontSize * (scale[block.heading - 1] ?? 1) : fontSize;
    use(fonts.regular, size);
    const height = doc.currentLineHeight(true) + lineGap;
    const left = Math.min(block.depth * indent, width * 0.5);
    const available = width - left;
    const gap = block.gap === 'block' ? paragraphGap : block.gap === 'item' ? itemGap : 0;

    const rows: Segment[][] = [];
    for (const row of splitRows(block.runs)) {
      let segments: Segment[] = [];
      let x = 0;
      const put = (text: string, font: string, w: number) => {
        const last = segments[segments.length - 1];
        if (last && last.font === font) last.text += text;
        else segments.push({ text, font, x: left + x });
        x += w;
      };
      const flush = () => {
        const last = segments[segments.length - 1];
        if (last) {
          last.text = last.text.trimEnd();
          if (last.text === '') segments.pop();
        }
        rows.push(segments);
        segments = [];
        x = 0;
      };
      for (const word of splitWords(row)) {
        const pieces = word.parts.map((part) => {
          const font = fontOf(part);
          return { text: part.text, font, w: measure(part.text, font, size) };
        });
        const wordWidth = pieces.reduce((sum, piece) => sum + piece.w, 0);
        if (x > 0 && x + wordWidth > available) flush();
        if (wordWidth <= available) {
          for (const piece of pieces) put(piece.text, piece.font, piece.w);
        } else {
          for (const piece of pieces) {
            for (const char of piece.text) {
              const w = measure(char, piece.font, size);
              if (x > 0 && x + w > available) flush();
              put(char, piece.font, w);
            }
          }
        }
        const last = segments[segments.length - 1];
        if (word.space && last) put(' ', last.font, measure(' ', last.font, size));
      }
      if (segments.length > 0) flush();
    }
    if (rows.length === 0 && block.marker) rows.push([]);
    rows.forEach((segments, index) => {
      if (index === 0 && block.marker) {
        segments.unshift({
          text: block.marker,
          font: fonts.regular,
          x: Math.max(0, left - indent),
        });
      }
      lines.push({
        segments,
        fontSize: size,
        height,
        gap: index === 0 ? gap : 0,
        keepWithNext: block.heading > 0,
      });
    });
  }
  return { lines, height: lines.reduce((sum, line) => sum + line.gap + line.height, 0) };
}

/** Zeichnet gesetzte Zeilen über beliebig viele Seiten und liefert die Unterkante. */
export function drawMarkdown(
  doc: PDFKit.PDFDocument,
  layout: MarkdownPdfLayout,
  frame: MarkdownPdfFrame,
): number {
  let y = frame.y;
  let fresh = false;
  layout.lines.forEach((line, index) => {
    const next = line.keepWithNext ? layout.lines[index + 1] : undefined;
    const needed = line.height + (next ? next.gap + next.height : 0);
    if (y + line.gap + needed > frame.bottom()) {
      y = frame.newPage();
      fresh = true;
    }
    // Nur die erste Zeile einer neuen Seite lässt den Absatzabstand weg.
    if (!fresh) y += line.gap;
    else fresh = false;
    doc.fontSize(line.fontSize);
    for (const segment of line.segments) {
      doc.font(segment.font).text(segment.text, frame.x + segment.x, y, { lineBreak: false });
    }
    y += line.height;
  });
  doc.y = y;
  return y;
}

function splitRows(runs: MarkdownRun[]): MarkdownRun[][] {
  const rows: MarkdownRun[][] = [[]];
  for (const run of runs) {
    run.text.split('\n').forEach((text, index) => {
      if (index > 0) rows.push([]);
      if (text) rows[rows.length - 1]?.push({ ...run, text });
    });
  }
  return rows;
}

/** Wörter, die über einen Wechsel der Auszeichnung reichen dürfen. */
function splitWords(
  row: MarkdownRun[],
): Array<{ parts: MarkdownRun[]; space: MarkdownRun | null }> {
  const words: Array<{ parts: MarkdownRun[]; space: MarkdownRun | null }> = [];
  let open: { parts: MarkdownRun[]; space: MarkdownRun | null } | null = null;
  for (const run of row) {
    // Geschützte Leerzeichen trennen nicht.
    for (const token of run.text.split(/([ \t]+)/)) {
      if (token === '') continue;
      if (/^[ \t]/.test(token)) {
        if (open) open.space = run;
        open = null;
      } else {
        if (!open) {
          open = { parts: [], space: null };
          words.push(open);
        }
        open.parts.push({ ...run, text: token });
      }
    }
  }
  return words;
}
