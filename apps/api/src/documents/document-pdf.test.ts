import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { defaultDocumentLayout, documentTypography, mmToPt, type DocumentLayout } from '@hp/shared';
import { PDFDocument } from 'pdf-lib';
import { unwrapUnderlay } from '../admin/letterhead-pdf.test-helper';
import { pdfTexts, type PdfText } from '../markdown/pdf-texts.test-helper';
import { pdfPlainText, renderDocumentPdf, type DocumentPdfInput } from './document-pdf';

describe('Dokument-PDF', () => {
  it('trägt Praxis, Patient und Text', async () => {
    const pdf = await renderDocumentPdf({
      practice: {
        name: 'Lindenpraxis',
        street: 'Waldweg 1',
        postalCode: '70173',
        city: 'Stuttgart',
        email: 'praxis@example.test',
        phone: '',
      },
      patient: {
        salutation: 'Frau',
        name: 'Mira Holz',
        street: 'Lindenweg',
        houseNumber: '4',
        postalCode: '10115',
        city: 'Berlin',
      },
      kind: 'letter',
      title: 'Befund',
      date: '15.12.2026',
      body: 'ALTTEXT-ALPHA bleibt lesbar.',
    });
    assert.equal(pdf.subarray(0, 5).toString('latin1'), '%PDF-');
    const text = pdfPlainText(pdf);
    assert.match(text, /Lindenpraxis/);
    assert.match(text, /Mira Holz/);
    assert.match(text, /ALTTEXT-ALPHA/);
    assert.match(text, /Befund/);
  });

  it('verwendet die gewählte Schriftfamilie', async () => {
    const regular = readFileSync('/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf');
    const pdf = await renderDocumentPdf(
      {
        practice: {
          name: 'Lindenpraxis',
          street: 'Waldweg 1',
          postalCode: '70173',
          city: 'Stuttgart',
          email: '',
          phone: '',
        },
        patient: {
          salutation: 'Frau',
          name: 'Mira Holz',
          street: 'Lindenweg',
          houseNumber: '4',
          postalCode: '10115',
          city: 'Berlin',
        },
        kind: 'letter',
        title: 'Befund',
        date: '15.12.2026',
        body: 'Text in Liberation.',
      },
      { regular, bold: null, italic: null, boldItalic: null },
    );
    assert.match(pdf.toString('latin1'), /LiberationSans/);
  });

  it('setzt DIN A5 und legt das Briefpapier unter den Brief', async () => {
    const plain = await renderDocumentPdf(sample);
    const marked = await renderDocumentPdf({
      ...sample,
      pageSize: { widthMm: 148, heightMm: 210 },
      letterheadFirst: {
        kind: 'svg',
        svg: '<svg xmlns="http://www.w3.org/2000/svg" width="148mm" height="210mm"><rect width="148mm" height="16mm" fill="#c41e3a"/></svg>',
      },
    });
    const box = await mediaBox(marked);
    assert.ok(Math.abs(box.width - mmToPt(148)) < 1);
    assert.ok(Math.abs(box.height - mmToPt(210)) < 1);
    assert.equal(marked.equals(plain), false);
    assert.match(pdfPlainText(marked), /Mira Holz/);
    assert.equal(pdfPlainText(marked).includes('Lindenpraxis'), false);
  });

  it('erzeugt ohne Briefpapier das Standardlayout', async () => {
    const pdf = await renderDocumentPdf(sample);
    const box = await mediaBox(pdf);
    assert.ok(Math.abs(box.width - mmToPt(210)) < 1);
    assert.ok(Math.abs(box.height - mmToPt(297)) < 1);
    assert.match(pdfPlainText(pdf), /Lindenpraxis/);
  });

  it('verwendet die gespeicherten Abstände', async () => {
    const pdf = await renderDocumentPdf({
      ...sample,
      spacing: {
        contentTopFirstMm: 70,
        contentTopFollowMm: 40,
        bottomGapFirstMm: 24,
        bottomGapFollowMm: 20,
        marginLeftMm: 22,
        marginRightMm: 18,
      },
    });
    assert.equal(pdf.subarray(0, 5).toString('latin1'), '%PDF-');
    assert.match(pdfPlainText(pdf), /ALTTEXT-ALPHA/);
    assert.match(pdfPlainText(pdf), /Mira Holz/);
  });
});

const sample = {
  practice: {
    name: 'Lindenpraxis',
    street: 'Waldweg 1',
    postalCode: '70173',
    city: 'Stuttgart',
    email: 'praxis@example.test',
    phone: '',
  },
  patient: {
    salutation: 'Frau',
    name: 'Mira Holz',
    street: 'Lindenweg',
    houseNumber: '4',
    postalCode: '10115',
    city: 'Berlin',
  },
  kind: 'letter' as const,
  title: 'Befund',
  date: '15.12.2026',
  body: 'ALTTEXT-ALPHA bleibt lesbar.',
};

async function mediaBox(pdf: Buffer): Promise<{ width: number; height: number }> {
  const document = await PDFDocument.load(pdf);
  const page = document.getPage(0);
  return { width: page.getWidth(), height: page.getHeight() };
}

describe('Bausteine der Dokument-PDF', () => {
  const a4 = { widthMm: 210, heightMm: 297 };
  const base: DocumentPdfInput = {
    ...sample,
    patient: { ...sample.patient, birthDate: '12.04.1990' },
  };
  const layout = (change: Partial<DocumentLayout> = {}) => ({
    ...defaultDocumentLayout('letter', a4),
    ...change,
  });
  const texts = async (change: Partial<DocumentPdfInput> = {}) =>
    pdfTexts(await renderDocumentPdf({ ...base, ...change }));
  const find = (all: PdfText[], text: string) => {
    const found = all.find((entry) => entry.text === text);
    assert.ok(found, text);
    return found;
  };
  const has = (all: PdfText[], text: string) => all.some((entry) => entry.text.includes(text));
  const near = (actual: number, expected: number) =>
    assert.ok(Math.abs(actual - expected) < 0.5, `${actual} statt ${expected}`);
  /** Oberkante der Zeile in Punkt, aus der Grundlinie von Helvetica. */
  const top = (entry: PdfText) => mmToPt(297) - entry.y - entry.size * 0.718;
  const long = Array.from({ length: 50 }, (_, index) => `Zeile ${index}`).join('\n');

  it('beginnt Folgeseiten mit übernommenem Briefpapier unter dem Kopf und nummeriert unten', async () => {
    const paper = {
      kind: 'svg' as const,
      svg: '<svg xmlns="http://www.w3.org/2000/svg" width="210mm" height="297mm"><rect width="210mm" height="45mm" fill="#c41e3a"/></svg>',
    };
    const followTop = (all: PdfText[]) =>
      Math.min(...all.filter((e) => e.page === 1 && e.text.startsWith('Zeile')).map(top));
    const underlaid = async (change: Partial<DocumentPdfInput>) =>
      pdfTexts(await unwrapUnderlay(await renderDocumentPdf({ ...base, ...change })));
    const reused = await underlaid({ body: long, letterheadFirst: paper });
    near(followTop(reused), mmToPt(100));
    near(
      followTop(await underlaid({ body: long, letterheadFirst: paper, letterheadFollow: paper })),
      mmToPt(defaultDocumentLayout('letter', a4).contentTopFollowMm),
    );
    const preset = layout();
    const number = reused.find((e) => e.page === 1 && e.text.startsWith('Seite 2'));
    assert.ok(number);
    near(top(number), mmToPt(preset.pageNumberYMm));
    assert.ok(top(number) > mmToPt(297 - preset.bottomGapFollowMm));
  });

  it('setzt Adressfeld, Datum und Inhalt unabhängig voneinander', async () => {
    const before = await texts({ spacing: layout() });
    const after = await texts({
      spacing: layout({ addressXMm: 30, addressYMm: 60, dateRightMm: 25, dateYMm: 70 }),
    });
    near(find(before, 'Frau').x, mmToPt(24));
    near(top(find(before, 'Frau')), mmToPt(53));
    near(find(after, 'Frau').x, mmToPt(30));
    near(top(find(after, 'Frau')), mmToPt(60));
    near(find(before, '15.12.2026').x - find(after, '15.12.2026').x, mmToPt(15));
    near(top(find(after, '15.12.2026')), mmToPt(70));
    near(top(find(after, 'Befund')), mmToPt(100));
    // Helvetica: acht Ziffern zu 556 und zwei Punkte zu 278 Einheiten.
    near(find(after, '15.12.2026').x + 5.004 * 10, mmToPt(185));
  });

  it('schaltet jeden Baustein einzeln', async () => {
    const all = await texts({ spacing: layout({ kindEnabled: true, pageNumberMode: 'always' }) });
    assert.ok(has(all, 'Lindenweg 4'));
    assert.ok(has(all, 'Seite 1 von 1'));
    assert.ok(top(find(all, 'Brief')) > top(find(all, '15.12.2026')));
    near(find(all, 'Seite 1 von 1').x, mmToPt(155));
    const none = await texts({
      spacing: layout({ recipientBlock: 'none', dateEnabled: false, pageNumberMode: 'off' }),
    });
    for (const text of ['Mira Holz', '15.12.2026', 'Brief', 'Seite']) {
      assert.equal(has(none, text), false, text);
    }
    const onlyKind = await texts({ spacing: layout({ dateEnabled: false, kindEnabled: true }) });
    near(top(find(onlyKind, 'Brief')), mmToPt(53));
    const compact = await texts({ spacing: layout({ recipientBlock: 'patient' }) });
    assert.ok(has(compact, 'geb. 12.04.1990'));
    assert.equal(has(compact, 'Lindenweg'), false);
  });

  it('nummeriert Briefe nur bei mehreren Seiten', async () => {
    assert.equal(has(await texts(), 'Seite'), false);
    const two = await texts({ body: long });
    assert.equal(find(two, 'Seite 1 von 2').page, 0);
    assert.equal(find(two, 'Seite 2 von 2').page, 1);
    const preview = await texts({ body: long, preview: true });
    assert.deepEqual(
      preview.filter((entry) => entry.text !== 'VORSCHAU'),
      two,
    );
  });

  it('zeigt auf Rezepten Name, Geburtsdatum und Datum', async () => {
    const rx = await texts({
      kind: 'prescription',
      pageSize: { widthMm: 148, heightMm: 210 },
      body: long,
    });
    assert.ok(has(rx, 'Mira Holz'));
    assert.ok(has(rx, 'geb. 12.04.1990'));
    assert.ok(has(rx, '15.12.2026'));
    assert.equal(has(rx, 'Lindenweg'), false);
    assert.equal(has(rx, 'Seite'), false);
  });
});

describe('Formatierter Text in der Dokument-PDF', () => {
  const a4 = { widthMm: 210, heightMm: 297 };
  const render = async (body: string, change: Partial<DocumentPdfInput> = {}) =>
    pdfTexts(await renderDocumentPdf({ ...sample, body, bodyMarkdown: true, ...change }));
  const find = (all: PdfText[], text: string) => {
    const found = all.find((entry) => entry.text.trim() === text);
    assert.ok(found, text);
    return found;
  };

  it('zeichnet Überschriften, Auszeichnung, Listen und Links als Text', async () => {
    const all = await render(
      '# Kopf\n\n**fett** *kursiv*\n[Link](https://example.org) \\*Stern\\*\n\n- Punkt\n\n3. Drei',
    );
    const heading = find(all, 'Kopf');
    assert.equal(heading.font, 'Helvetica-Bold');
    assert.ok(heading.size > 11 && heading.size <= 14);
    assert.equal(find(all, 'fett').font, 'Helvetica-Bold');
    assert.equal(find(all, 'kursiv').font, 'Helvetica-Oblique');
    assert.ok(find(all, 'Link *Stern*').y < find(all, 'fett').y);
    find(all, '•');
    find(all, '3.');
    assert.ok(find(all, 'Punkt').x > find(all, '•').x);
    assert.equal(
      all.some((entry) => entry.text.includes('example.org')),
      false,
    );
  });

  it('lässt reinen Text unverändert', async () => {
    const all = await render('# **roh**', { bodyMarkdown: false });
    assert.equal(find(all, '# **roh**').font, 'Helvetica');
  });

  const formats = [
    { kind: 'letter' as const, page: a4 },
    { kind: 'prescription' as const, page: { widthMm: 148, heightMm: 210 } },
    { kind: 'prescription' as const, page: { widthMm: 105, heightMm: 148 } },
    { kind: 'prescription' as const, page: { widthMm: 60, heightMm: 60 } },
  ];

  for (const { kind, page } of formats) {
    it(`gibt langen Text auf ${page.widthMm} × ${page.heightMm} mm vollständig im Inhaltsbereich aus`, async () => {
      const spacing = { ...defaultDocumentLayout(kind, page), pageNumberMode: 'always' as const };
      const count = page.widthMm < 100 ? 150 : 1500;
      const words = Array.from({ length: count }, (_, index) => `w${index}x`);
      const body = [
        `# ${'Überschrift '.repeat(6)}`,
        words.slice(0, count / 2).join(' '),
        words
          .slice(count / 2)
          .map((word, index) => (index % 10 === 0 ? `\n- **${word}**` : word))
          .join(' ')
          .trim(),
        'W'.repeat(200),
      ].join('\n\n');
      const all = await render(body, { kind, pageSize: page, spacing });
      const pages = Math.max(...all.map((entry) => entry.page)) + 1;
      assert.ok(pages > 2);
      const content = all.filter((entry) => /w\d+x|Überschrift|^W+$|^•$/.test(entry.text));
      const joined = content.map((entry) => entry.text).join(' ');
      assert.deepEqual(joined.match(/w\d+x/g), words);
      assert.equal(
        content.filter((e) => /^W+$/.test(e.text)).reduce((sum, e) => sum + e.text.length, 0),
        200,
      );
      const height = mmToPt(page.heightMm);
      for (const entry of content) {
        const first = entry.page === 0;
        const top = height - entry.y - entry.size * 0.718;
        const limit = height - mmToPt(first ? spacing.bottomGapFirstMm : spacing.bottomGapFollowMm);
        const start = mmToPt(first ? spacing.contentTopFirstMm : spacing.contentTopFollowMm);
        assert.ok(top >= start - 0.5 && top + entry.size <= limit + 0.5, `${top} ${entry.text}`);
        assert.ok(entry.x >= mmToPt(spacing.marginLeftMm) - 0.5);
        assert.ok(entry.x < mmToPt(page.widthMm - spacing.marginRightMm));
        assert.ok(entry.size <= documentTypography(page).titlePt + 0.01);
      }
      assert.equal(find(all, `Seite ${pages} von ${pages}`).page, pages - 1);
    });
  }

  it('beachtet eigene Abstände, Briefpapier der Folgeseiten und die Vorschau', async () => {
    const body = Array.from({ length: 80 }, (_, index) => `- Zeile ${index}`).join('\n');
    const spacing = {
      ...defaultDocumentLayout('letter', a4),
      contentTopFollowMm: 60,
      bottomGapFollowMm: 50,
      marginLeftMm: 30,
    };
    const paper = (color: string) => ({
      kind: 'svg' as const,
      svg: `<svg xmlns="http://www.w3.org/2000/svg" width="210mm" height="297mm"><rect width="210mm" height="20mm" fill="${color}"/></svg>`,
    });
    const underlaid = pdfTexts(
      await unwrapUnderlay(
        await renderDocumentPdf({
          ...sample,
          body,
          bodyMarkdown: true,
          spacing,
          letterheadFirst: paper('#c41e3a'),
          letterheadFollow: paper('#1e3ac4'),
        }),
      ),
    );
    const follow = underlaid.filter((entry) => entry.page === 1 && entry.text === '•');
    assert.ok(follow.length > 0);
    const top = (entry: PdfText) => mmToPt(297) - entry.y - entry.size * 0.718;
    assert.ok(Math.abs(top(follow[0] as PdfText) - mmToPt(60)) < 0.5);
    assert.ok(Math.abs((follow[0] as PdfText).x - mmToPt(30)) < 0.5);
    assert.ok(follow.every((entry) => top(entry) < mmToPt(247)));

    const preview = await render(body, { spacing, preview: true });
    assert.deepEqual(
      preview.filter((entry) => entry.text !== 'VORSCHAU'),
      await render(body, { spacing }),
    );
  });
});

describe('Zweiseitiger Brief mit eigenem Folgeseiten-Briefpapier', () => {
  const a4 = { widthMm: 210, heightMm: 297 };
  const top = (entry: PdfText) => mmToPt(297) - entry.y - entry.size * 0.718;
  const paper = (svg: string) => ({ kind: 'svg' as const, svg });
  /** Übliches Briefpapier: Kontaktblock oben rechts, Fußzeile unten. */
  const followPaper = paper(
    '<svg xmlns="http://www.w3.org/2000/svg" width="210mm" height="297mm">' +
      '<rect x="120mm" y="12mm" width="78mm" height="36mm" fill="#1e3a5f"/>' +
      '<rect x="16mm" y="272mm" width="178mm" height="18mm" fill="#1e3a5f"/>' +
      '</svg>',
  );
  const firstPaper = paper(
    '<svg xmlns="http://www.w3.org/2000/svg" width="210mm" height="297mm">' +
      '<rect x="120mm" y="12mm" width="78mm" height="36mm" fill="#1e3a5f"/>' +
      '<rect x="16mm" y="272mm" width="178mm" height="18mm" fill="#1e3a5f"/>' +
      '</svg>',
  );
  const paragraphs = Array.from(
    { length: 40 },
    (_, index) => `Testabsatz ${index + 1} mit etwas mehr Text, damit die Seite voll wird.`,
  ).join('\n\n');

  it('hält Absatzabstände nach dem Seitenumbruch und bleibt im Inhaltsbereich', async () => {
    const spacing = defaultDocumentLayout('letter', a4);
    const pdf = await unwrapUnderlay(
      await renderDocumentPdf({
        ...sample,
        body: `${paragraphs}\n\nTEST Ende des Briefes`,
        bodyMarkdown: true,
        spacing,
        letterheadFirst: firstPaper,
        letterheadFollow: followPaper,
      }),
    );
    const all = pdfTexts(pdf);
    const pages = Math.max(...all.map((entry) => entry.page)) + 1;
    assert.ok(pages >= 2, `erwartet mindestens zwei Seiten, waren ${pages}`);

    const gapOn = (page: number) => {
      const lines = all
        .filter((entry) => entry.page === page && /^Testabsatz \d+/.test(entry.text.trim()))
        .sort((a, b) => top(a) - top(b));
      assert.ok(lines.length >= 2, `Seite ${page + 1} hat zu wenige Absätze`);
      return top(lines[1] as PdfText) - top(lines[0] as PdfText);
    };
    const firstGap = gapOn(0);
    const followGap = gapOn(1);
    assert.ok(firstGap > 16, `Seite 1 ohne Absatzabstand: ${firstGap}`);
    assert.ok(
      Math.abs(followGap - firstGap) < 0.8,
      `Absatzabstand Seite 2 ${followGap} statt ${firstGap}`,
    );

    const content = all.filter((entry) => /Testabsatz|TEST Ende|Befund/.test(entry.text));
    for (const entry of content) {
      const first = entry.page === 0;
      const lineTop = top(entry);
      const limit = mmToPt(297 - (first ? spacing.bottomGapFirstMm : spacing.bottomGapFollowMm));
      const start = mmToPt(first ? spacing.contentTopFirstMm : spacing.contentTopFollowMm);
      assert.ok(
        lineTop >= start - 0.5 && lineTop + entry.size <= limit + 0.5,
        `${entry.text} liegt bei ${lineTop} außerhalb ${start}–${limit}`,
      );
    }

    const follow = content.filter((entry) => entry.page === 1);
    const followTop = Math.min(...follow.map(top));
    const followBottom = Math.max(...follow.map((entry) => top(entry) + entry.size));
    assert.ok(
      followTop >= mmToPt(48) - 0.5,
      `Folgeseite beginnt bei ${followTop} und überdeckt den Kontaktblock bis 48 mm`,
    );
    const firstPage = content.filter((entry) => entry.page === 0);
    const firstBottom = Math.max(...firstPage.map((entry) => top(entry) + entry.size));
    assert.ok(
      firstBottom <= mmToPt(272) + 0.5,
      `Seite 1 endet bei ${firstBottom} und überdeckt den Fußbereich ab 272 mm`,
    );
    assert.ok(
      followBottom <= mmToPt(272) + 0.5,
      `Seite 2 endet bei ${followBottom} und überdeckt den Fußbereich ab 272 mm`,
    );
  });
});
