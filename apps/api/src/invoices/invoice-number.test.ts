import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  formatInvoiceNumber,
  invoiceNumberPatternError,
  invoiceNumberStartError,
  invoiceNumberUsesYear,
} from '@hp/shared';

describe('Nummernkreis', () => {
  it('bildet die Voreinstellung und lehnt ein Muster ohne Nummer ab', () => {
    assert.equal(formatInvoiceNumber('RE-{jahr}-{nummer}', '2026-12-25', 1), 'RE-2026-0001');
    assert.equal(formatInvoiceNumber('R{jahr}{monat}-{nummer:3}', '2026-04-02', 12), 'R202604-012');
    assert.equal(invoiceNumberPatternError('RE-{jahr}-{nummer}'), null);
    assert.match(invoiceNumberPatternError('RE-{jahr}') ?? '', /nummer/);
    assert.match(invoiceNumberPatternError('RE {nummer}') ?? '', /Buchstaben/);
    assert.equal(invoiceNumberStartError(100), null);
    assert.match(invoiceNumberStartError(0) ?? '', /Startnummer/);
    assert.equal(invoiceNumberUsesYear('RE-{jahr}-{nummer}'), true);
    assert.equal(invoiceNumberUsesYear('R-{nummer}'), false);
  });
});
