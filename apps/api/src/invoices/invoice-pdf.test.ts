import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { readFileSync } from 'node:fs';
import {
  CONTENT_LEFT_MM,
  DEFAULT_INVOICE_LAYOUT,
  defaultLayoutFor,
  layoutError,
  mmToPt,
  pageSizeMm,
  type InvoiceLayout,
} from '@hp/shared';
import PDFDocumentKit from 'pdfkit';
import { pdfPlainText } from '../documents/document-pdf';
import { registerPdfFonts, type PdfFontFiles } from '../documents/pdf-fonts';
import { pdfTexts } from '../markdown/pdf-texts.test-helper';
import { columnLayout, renderInvoicePdf, type InvoicePdfInput } from './invoice-pdf';

const sample: InvoicePdfInput = {
  number: 'RE-2026-0001',
  title: 'Behandlung Dezember',
  issuedOn: '2026-12-24',
  dueOn: '2027-01-07',
  parties: {
    practice: {
      name: 'Praxis Nord',
      street: 'Waldweg 1',
      postalCode: '10115',
      city: 'Berlin',
      email: '',
      phone: '',
    },
    patient: {
      name: 'Mara Feld',
      salutation: 'Frau',
      street: 'Lindenweg',
      houseNumber: '4',
      postalCode: '10115',
      city: 'Berlin',
      email: 'mara.feld@praxis.test',
    },
  },
  lines: [
    {
      text: 'Heilbehandlung',
      quantity: '1',
      unit: 'Stück',
      unitPrice: '80.00',
      vat: false,
      lineNet: '80.00',
      sessionNoteId: null,
      billingMode: null,
      durationMinutes: null,
    },
  ],
  exemptNet: '80.00',
  taxableNet: '0.00',
  vatAmount: '0.00',
  grossAmount: '80.00',
  taxNote: 'Steuerfrei nach § 4 Nr. 14 Buchst. a UStG.',
  giroText: null,
  vatId: '',
};

describe('Rechnungs-PDF', () => {
  it('beschriftet die Stornorechnung ohne GiroCode und Zahlungsaufforderung', async () => {
    const pdf = await renderInvoicePdf({
      ...sample,
      number: 'RE-2026-0002',
      lines: sample.lines.map((line) => ({ ...line, unitPrice: '-0.50', lineNet: '-0.50' })),
      exemptNet: '-0.50',
      grossAmount: '-0.50',
      giroText: 'BCD\n002',
      cancellation: {
        originalNumber: 'RE-2026-0001',
        originalIssuedOn: '2026-12-01',
        reason: 'Tippfehler',
      },
    });
    const text = pdfPlainText(pdf);
    assert.match(text, /Stornorechnung/);
    assert.match(text, /Storno zu Rechnung RE-2026-0001 vom 01\.12\.2026/);
    assert.match(text, /Grund: Tippfehler/);
    assert.match(text, /-0,50/);
    assert.doesNotMatch(text, /GiroCode|berweisen|07\.01\.2027/);
    assert.doesNotMatch(pdf.toString('latin1'), /\/Subtype \/Image/);
  });

  it('setzt das Adressfeld an die gespeicherte Höhe', async () => {
    const low = await renderInvoicePdf({
      ...sample,
      layout: { ...DEFAULT_INVOICE_LAYOUT, addressYMm: 53 },
    });
    const high = await renderInvoicePdf({
      ...sample,
      layout: { ...DEFAULT_INVOICE_LAYOUT, addressYMm: 90 },
    });
    assert.match(pdfPlainText(low), /Mara Feld/);
    const lowY = addressY(low);
    const highY = addressY(high);
    assert.ok(lowY !== null && highY !== null);
    assert.ok(Math.abs(lowY - highY - mmToPt(37)) < 2);
    assert.ok(lowY > highY);
  });

  it('legt den hochgeladenen Briefbogen unter die Rechnung', async () => {
    const plain = await renderInvoicePdf(sample);
    const marked = await renderInvoicePdf({
      ...sample,
      letterheadFirst: {
        kind: 'svg',
        svg: '<svg xmlns="http://www.w3.org/2000/svg" width="210mm" height="297mm"><rect width="210mm" height="20mm" fill="#c41e3a"/></svg>',
      },
    });
    assert.equal(plain.subarray(0, 5).toString('latin1'), '%PDF-');
    assert.equal(marked.subarray(0, 5).toString('latin1'), '%PDF-');
    assert.equal(marked.equals(plain), false);
    assert.ok(marked.length > plain.length);
    assert.match(pdfPlainText(marked), /Mara Feld/);
  });

  it('verschiebt den Datenblock mit dem Abstand rechts', async () => {
    const near = await renderInvoicePdf({
      ...sample,
      layout: { ...DEFAULT_INVOICE_LAYOUT, metaRightMm: 10 },
    });
    const far = await renderInvoicePdf({
      ...sample,
      layout: { ...DEFAULT_INVOICE_LAYOUT, metaRightMm: 28 },
    });
    assert.match(pdfPlainText(near), /RE-2026-0001/);
    assert.match(pdfPlainText(far), /RE-2026-0001/);
    assert.equal(near.equals(far), false);
  });

  it('setzt DIN A5 als Seitenmaß', async () => {
    const pdf = await renderInvoicePdf({ ...sample, layout: defaultLayoutFor('a5') });
    const box = mediaBox(pdf);
    assert.ok(box);
    assert.ok(Math.abs(box.width - mmToPt(148)) < 1);
    assert.ok(Math.abs(box.height - mmToPt(210)) < 1);
  });

  it('bettet die gewählte Schrift ein', async () => {
    const regular = readFileSync('/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf');
    const bold = readFileSync('/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf');
    const pdf = await renderInvoicePdf({
      ...sample,
      fontFiles: { regular, bold, italic: null, boldItalic: null },
    });
    assert.match(pdf.toString('latin1'), /LiberationSans/);
    assert.equal(pdf.toString('latin1').includes('/BaseFont /Helvetica'), false);
  });

  it('hält jeden Spaltenkopf in der gezeichneten Schrift in seiner Spalte', () => {
    const uploaded: PdfFontFiles = {
      regular: readFileSync('/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf'),
      bold: readFileSync('/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf'),
      italic: null,
      boldItalic: null,
    };
    const layouts = [DEFAULT_INVOICE_LAYOUT, smallestA4TableLayout()];
    for (const fontFiles of [null, uploaded]) {
      for (const layout of layouts) {
        assert.equal(layout.pageSize, 'a4');
        assert.equal(layoutError(layout), null);
        assertHeadersFit(layout, fontFiles);
      }
    }
  });

  it('hält auf DIN A4 die festen Spaltenbreiten unabhängig vom Inhalt', () => {
    const width = mmToPt(DEFAULT_INVOICE_LAYOUT.contentRightMm - CONTENT_LEFT_MM);
    const columns = columnLayout(0, width);
    const expected = [94, 14, 15, 19, 9, 19];
    expected.forEach((millimetres, index) => {
      assert.ok(Math.abs((columns[index]?.width ?? 0) - mmToPt(millimetres)) < 0.05);
    });
  });

  const formatted = (text: string, textMarkdown = true) =>
    sample.lines.map((line) => ({ ...line, text, textMarkdown }));

  it('zeigt die Formatierung in PDF, Vorschau und Stornorechnung', async () => {
    const lines = formatted('Kopf\n\nErster **fetter** Absatz\nzweite Zeile\n\n- Punkt *schräg*');
    const cancellation = { originalNumber: 'RE-1', originalIssuedOn: '2026-12-01', reason: null };
    for (const extra of [{}, { preview: true }, { cancellation }]) {
      const texts = pdfTexts(await renderInvoicePdf({ ...sample, ...extra, lines }));
      const find = (text: string) => {
        const hit = texts.find((item) => item.text.trim() === text);
        assert.ok(hit, text);
        return hit;
      };
      assert.equal(find('fetter').font, 'Helvetica-Bold');
      assert.equal(find('schräg').font, 'Helvetica-Oblique');
      assert.equal(find('Erster').font, 'Helvetica');
      assert.ok(find('Kopf').y > find('Erster').y);
      assert.ok(find('Erster').y > find('zweite Zeile').y);
      assert.ok(find('Punkt').x > find('•').x);
      assert.equal(find('0 %').y, find('Kopf').y);
      assert.ok(!texts.some((item) => item.text.includes('*')));
    }
  });

  it('lässt reinen Text früherer Rechnungen unverändert', async () => {
    const text = '# Alt **kein** Fett *';
    const cancellation = { originalNumber: 'RE-1', originalIssuedOn: '2026-12-01', reason: null };
    const texts = pdfTexts(
      await renderInvoicePdf({ ...sample, cancellation, lines: formatted(text, false) }),
    );
    assert.equal(texts.find((item) => item.text === text)?.font, 'Helvetica');
  });

  it('führt lange Positionen über mehrere Seiten innerhalb des Inhaltsbereichs', async () => {
    const words = Array.from({ length: 2400 }, (_, index) => `w${index}ö`);
    const text = words
      .map((word, index) => (index % 10 === 0 ? `**${word}**` : word))
      .join(' ')
      .slice(0, 20_000);
    const count = text.split(' ').length - 1;
    for (const layout of [DEFAULT_INVOICE_LAYOUT, smallestA4TableLayout()]) {
      const page = pageSizeMm(layout.pageSize);
      const left = mmToPt(CONTENT_LEFT_MM);
      const [column] = columnLayout(left, mmToPt(layout.contentRightMm) - left);
      const lines = [...formatted(text), ...formatted('Danach')];
      const texts = pdfTexts(await renderInvoicePdf({ ...sample, layout, lines }));
      const body = texts.filter((item) => /^w\d/.test(item.text));
      assert.ok((body[body.length - 1]?.page ?? 0) >= 3);
      const joined = body.map((item) => item.text).join(' ');
      for (let index = 0; index < count; index += 1) {
        assert.ok(joined.includes(`w${index}ö`), `w${index}ö fehlt`);
      }
      const doc = new PDFDocumentKit({ size: 'A4', margin: 0 });
      for (const item of body) {
        const top = mmToPt(item.page === 0 ? layout.contentTopFirstMm : layout.contentTopFollowMm);
        const bottom = mmToPt(item.page === 0 ? layout.bottomGapFirstMm : layout.bottomGapFollowMm);
        assert.ok(item.y >= bottom, `unter dem Rand: ${item.y}`);
        assert.ok(mmToPt(page.heightMm) - item.y >= top, 'über dem Rand');
        doc.font(item.font).fontSize(item.size);
        assert.ok(item.x >= column.x - 0.01);
        assert.ok(item.x + doc.widthOfString(item.text) <= column.x + column.width + 0.5);
      }
      doc.end();
      assert.equal(texts.filter((item) => item.text === '0 %').length, 2);
      assert.ok(texts.some((item) => item.text === 'Danach'));
      assert.ok(texts.some((item) => item.text === 'Gesamtbetrag'));
    }
  });

  it('lässt 99.999,99 € einzeilig in der Betragsspalte', () => {
    const amount = '99.999,99 €';
    const layouts = [DEFAULT_INVOICE_LAYOUT, smallestA4TableLayout()];
    for (const layout of layouts) {
      const width = mmToPt(layout.contentRightMm - CONTENT_LEFT_MM);
      const columns = columnLayout(0, width);
      const doc = new PDFDocumentKit({ size: 'A4', margin: 0 });
      doc.font('Helvetica').fontSize(9);
      assert.ok(doc.widthOfString(amount) <= (columns[3]?.width ?? 0));
      assert.ok(doc.widthOfString(amount) <= (columns[5]?.width ?? 0));
      doc.end();
    }
  });
});

const TABLE_HEADERS: Array<[string, number, 'left' | 'right']> = [
  ['Beschreibung', 0, 'left'],
  ['Menge', 1, 'right'],
  ['Einheit', 2, 'left'],
  ['Einzelpreis', 3, 'right'],
  ['USt.', 4, 'right'],
  ['Netto', 5, 'right'],
];

function assertHeadersFit(layout: InvoiceLayout, fontFiles: PdfFontFiles | null): void {
  const width = mmToPt(layout.contentRightMm - CONTENT_LEFT_MM);
  const columns = columnLayout(0, width);
  const doc = new PDFDocumentKit({ size: 'A4', margin: 0 });
  const fonts = registerPdfFonts(doc, fontFiles);
  doc.font(fonts.bold).fontSize(8);
  for (const [label, index] of TABLE_HEADERS) {
    const column = columns[index];
    assert.ok(column, label);
    assert.ok(
      doc.widthOfString(label) <= column.width,
      `${label} passt nicht in ${column.width.toFixed(2)} pt bei ${layout.pageSize} ${layout.contentRightMm} mm`,
    );
  }
  doc.end();
}

function smallestA4TableLayout(): InvoiceLayout {
  const base = defaultLayoutFor('a4');
  const page = pageSizeMm('a4');
  const minRight = 150;
  const minMetaRight = 0;
  for (const metaRightMm of [base.metaRightMm, minMetaRight]) {
    for (
      let right = minRight;
      right <= page.widthMm;
      right = Math.round((right + 0.01) * 100) / 100
    ) {
      const layout = { ...base, metaRightMm, contentRightMm: right };
      if (layoutError(layout) === null) return layout;
    }
  }
  throw new Error('Keine gültige A4-Tabelle gefunden.');
}

function addressY(pdf: Buffer): number | null {
  const raw = pdf.toString('latin1');
  const match = raw.match(/1 0 0 1 72\.28[0-9]* ([0-9.]+) Tm/);
  return match ? Number(match[1]) : null;
}

function mediaBox(pdf: Buffer): { width: number; height: number } | null {
  const match = pdf
    .toString('latin1')
    .match(/\/MediaBox\s*\[\s*0\s+0\s+([0-9.]+)\s+([0-9.]+)\s*\]/);
  if (!match) return null;
  return { width: Number(match[1]), height: Number(match[2]) };
}
