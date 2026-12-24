import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { DEFAULT_INVOICE_LAYOUT, layoutError, roundLayout } from '@hp/shared';

describe('Rechnungslayout', () => {
  it('nimmt die Voreinstellung an und lehnt ein Maß außerhalb der Seite ab', () => {
    assert.equal(layoutError(DEFAULT_INVOICE_LAYOUT), null);
    assert.match(
      layoutError({ ...DEFAULT_INVOICE_LAYOUT, addressYMm: 240 }) ?? '',
      /Adressfeld, oben/,
    );
    assert.match(
      layoutError({ ...DEFAULT_INVOICE_LAYOUT, addressXMm: 140, addressWidthMm: 85 }) ?? '',
      /Seitenrand|hinaus/,
    );
    assert.equal(roundLayout({ ...DEFAULT_INVOICE_LAYOUT, qrSizeMm: 32.126 }).qrSizeMm, 32.13);
  });
});
