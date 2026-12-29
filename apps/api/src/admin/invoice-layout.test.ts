import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  DEFAULT_INVOICE_LAYOUT,
  defaultLayoutFor,
  layoutError,
  metaRightEdgeMm,
  roundLayout,
} from '@hp/shared';

describe('Rechnungslayout', () => {
  it('nimmt die Voreinstellung an und lehnt ein Maß außerhalb der Seite ab', () => {
    assert.equal(layoutError(DEFAULT_INVOICE_LAYOUT), null);
    assert.equal(layoutError(defaultLayoutFor('a5')), null);
    assert.equal(layoutError(defaultLayoutFor('letter')), null);
    assert.equal(DEFAULT_INVOICE_LAYOUT.metaRightMm, 10);
    assert.equal(metaRightEdgeMm(DEFAULT_INVOICE_LAYOUT), 200);
    assert.match(
      layoutError({ ...DEFAULT_INVOICE_LAYOUT, addressYMm: 240 }) ?? '',
      /Adressfeld, oben/,
    );
    assert.match(
      layoutError({ ...DEFAULT_INVOICE_LAYOUT, addressXMm: 140, addressWidthMm: 85 }) ?? '',
      /Seitenrand|hinaus/,
    );
    assert.match(
      layoutError({ ...defaultLayoutFor('a5'), contentRightMm: 200 }) ?? '',
      /Rechte Kante/,
    );
    assert.match(
      layoutError({ ...DEFAULT_INVOICE_LAYOUT, metaRightMm: 120 }) ?? '',
      /Adressfeld|Datenblock/,
    );
    assert.equal(roundLayout({ ...DEFAULT_INVOICE_LAYOUT, qrSizeMm: 32.126 }).qrSizeMm, 32.13);
  });
});
