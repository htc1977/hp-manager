import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { readFileSync } from 'node:fs';
import { DEFAULT_INVOICE_LAYOUT, defaultLayoutFor, mmToPt } from '@hp/shared';
import { pdfPlainText } from '../documents/document-pdf';
import { renderInvoicePdf, type InvoicePdfInput } from './invoice-pdf';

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
});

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
