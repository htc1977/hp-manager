import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import PDFDocumentKit from 'pdfkit';
import { HELVETICA_FONTS } from '../documents/pdf-fonts';
import { escapeMarkdown, markdownToPlainText, parseMarkdown, restrictMarkdown } from './markdown';
import { drawMarkdown, layoutMarkdown } from './markdown-pdf';
import { pdfTexts } from './pdf-texts.test-helper';

const style = { fonts: HELVETICA_FONTS, fontSize: 10, width: 200 };

function render(draw: (doc: PDFKit.PDFDocument) => void): Promise<Buffer> {
  return new Promise((resolve) => {
    const doc = new PDFDocumentKit({ size: 'A4', margin: 0, compress: false });
    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    draw(doc);
    doc.end();
  });
}

describe('Markdown', () => {
  it('liest Absätze, Umbrüche, Auszeichnung und Listen', () => {
    const blocks = parseMarkdown('# Kopf\n\neins **zwei**\n*drei*\n\n3. a\n4. b\n   - c');
    assert.equal(blocks[0]?.heading, 1);
    assert.deepEqual(blocks[1]?.runs, [
      { text: 'eins ', bold: false, italic: false },
      { text: 'zwei', bold: true, italic: false },
      { text: '\n', bold: false, italic: false },
      { text: 'drei', bold: false, italic: true },
    ]);
    assert.deepEqual(
      blocks.slice(2).map((block) => [block.marker, block.depth, block.gap]),
      [
        ['3.', 1, 'block'],
        ['4.', 1, 'item'],
        ['•', 2, 'item'],
      ],
    );
  });

  it('gibt reinen Text mit Umbrüchen und Listenpunkten aus', () => {
    assert.equal(
      markdownToPlainText('# Kopf\n\n**eins**\n[zwei](https://example.org)\n\n- a\n  b\n- c'),
      'Kopf\n\neins\nzwei\n\n• a\n  b\n• c',
    );
  });

  it('beschränkt auf die erlaubten Formate', () => {
    const source = '## Kopf *x*\n\n**fett** *kursiv* [Link](https://example.org)\n\n- a';
    assert.equal(
      restrictMarkdown(source, ['fett', 'kursiv', 'listen']),
      '**Kopf _x_**\n\n**fett** *kursiv* Link\n\n- a',
    );
    assert.equal(restrictMarkdown(source, []), 'Kopf x\n\nfett kursiv Link\n\na');
    assert.equal(
      restrictMarkdown(source, ['ueberschriften', 'fett', 'kursiv', 'links', 'listen']),
      source,
    );
  });

  it('erhält den Text aus Zitaten, Code, Bildern und HTML', () => {
    const source = '> Zitat\n\n---\n\n```\n*code*\n```\n\n![Bild](a.png) <Befund>\n\n[a]: /ziel';
    const result = restrictMarkdown(source, ['fett']);
    assert.equal(markdownToPlainText(result), 'Zitat\n\n*code*\n\nBild <Befund>\n\n[a]: /ziel');
    assert.ok(parseMarkdown(result).every((block) => block.runs.every((run) => !run.italic)));
  });

  it('maskiert reinen Text', () => {
    const text = '# Max *Muster*\n- [x](y) {{patient.name}}';
    const blocks = parseMarkdown(escapeMarkdown(text));
    assert.equal(blocks.length, 1);
    assert.deepEqual(blocks[0]?.runs, [{ text, bold: false, italic: false }]);
  });
});

describe('Markdown im PDF', () => {
  it('zeichnet Überschriften, Auszeichnung und Listen', async () => {
    const pdf = await render((doc) =>
      drawMarkdown(
        doc,
        layoutMarkdown(doc, '# Kopf\n\n**fett** *kursiv* ***beides***\n\n- Punkt', style),
        {
          x: 50,
          y: 50,
          bottom: () => 800,
          newPage: () => assert.fail('kein Umbruch erwartet'),
        },
      ),
    );
    const texts = pdfTexts(pdf).map((item) => [item.text.trim(), item.font, item.size]);
    assert.deepEqual(texts, [
      ['Kopf', 'Helvetica-Bold', 14],
      ['fett', 'Helvetica-Bold', 10],
      ['kursiv', 'Helvetica-Oblique', 10],
      ['beides', 'Helvetica-BoldOblique', 10],
      ['•', 'Helvetica', 10],
      ['Punkt', 'Helvetica', 10],
    ]);
  });

  it('hält Zeilen in der Spalte und verliert keinen Text', async () => {
    const long = 'W'.repeat(120);
    const source = `- ${'Wort **fett**gedruckt '.repeat(40)}\n  - ${long}`;
    const pdf = await render((doc) =>
      drawMarkdown(doc, layoutMarkdown(doc, source, { ...style, width: 90 }), {
        x: 50,
        y: 50,
        bottom: () => 300,
        newPage: () => {
          doc.addPage();
          return 60;
        },
      }),
    );
    const texts = pdfTexts(pdf);
    assert.ok(texts.some((item) => item.page > 2));
    const joined = texts.map((item) => item.text).join('');
    assert.equal(joined.split('Wort').length - 1, 40);
    assert.equal(joined.split('gedruckt').length - 1, 40);
    assert.equal(joined.replaceAll('Wort', '').split('W').length - 1, 120);
    await render((doc) => {
      for (const item of texts) {
        doc.font(item.font).fontSize(item.size);
        assert.ok(item.x >= 50 && item.x + doc.widthOfString(item.text) <= 140.5, item.text);
        const fromTop = 841.89 - item.y;
        assert.ok(fromTop <= 300 && fromTop >= 50, `${fromTop}`);
      }
    });
  });

  it('behält Absatzabstände nach dem Seitenumbruch', async () => {
    const source = Array.from({ length: 12 }, (_, index) => `Absatz ${index + 1}`).join('\n\n');
    const pdf = await render((doc) =>
      drawMarkdown(doc, layoutMarkdown(doc, source, { ...style, paragraphGap: 8 }), {
        x: 50,
        y: 50,
        bottom: () => 180,
        newPage: () => {
          doc.addPage();
          return 60;
        },
      }),
    );
    const texts = pdfTexts(pdf);
    const gapOn = (page: number) => {
      const lines = texts
        .filter((item) => item.page === page && item.text.startsWith('Absatz'))
        .sort((a, b) => b.y - a.y);
      assert.ok(lines.length >= 2, `Seite ${page + 1}`);
      return (lines[0] as (typeof lines)[0]).y - (lines[1] as (typeof lines)[0]).y;
    };
    const first = gapOn(0);
    const second = gapOn(1);
    assert.ok(first > 12, `Seite 1: ${first}`);
    assert.ok(Math.abs(second - first) < 0.4, `Seite 2 ${second} statt ${first}`);
  });
});
