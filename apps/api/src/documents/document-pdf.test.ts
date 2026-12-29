import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { mmToPt } from '@hp/shared';
import { PDFDocument } from 'pdf-lib';
import { pdfPlainText, renderDocumentPdf } from './document-pdf';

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
