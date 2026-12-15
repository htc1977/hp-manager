import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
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
});
