import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { defaultDocumentLayout, mmToPt, type DocumentLayout } from '@hp/shared';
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
      mmToPt(36),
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
