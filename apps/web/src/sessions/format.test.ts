import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { SessionAuditChange } from '@hp/shared';
import { sessionAuditLines, sessionInvoicePath } from './format';

const event = (change: Partial<SessionAuditChange>): SessionAuditChange => ({
  id: 1,
  actor: 'A',
  at: '2026-12-01T10:00:00Z',
  before: {},
  after: {},
  ...change,
});

describe('Rechnung an der Sitzung', () => {
  it('bietet die Rechnung nur für offene Sitzungen und berechtigte Rollen an', () => {
    const open = { id: 5, patientId: 2, billingStatus: 'unbilled', invoice: null } as const;
    assert.equal(sessionInvoicePath(open, true), '/rechnungen/neu?patientId=2&sessions=5');
    assert.equal(sessionInvoicePath(open, false), null);
    assert.equal(sessionInvoicePath({ ...open, billingStatus: 'billed' }, true), null);
    assert.equal(sessionInvoicePath({ ...open, invoice: { id: 1, number: 'R1' } }, true), null);
  });

  it('verlinkt Ausstellung und Storno im Verlauf', () => {
    const issued = sessionAuditLines(
      event({
        before: { billingStatus: 'unbilled', invoiceNumber: null },
        after: { billingStatus: 'billed', invoiceNumber: 'R1' },
        invoiceId: 7,
      }),
    );
    assert.deepEqual(issued[1], {
      text: 'Abgerechnet mit Rechnung ',
      invoice: { number: 'R1', id: 7 },
      suffix: '',
    });
    const cancelled = sessionAuditLines(
      event({ before: { invoiceNumber: 'R1' }, after: { invoiceNumber: null } }),
    );
    assert.deepEqual(cancelled[0], {
      text: 'Rechnung ',
      invoice: { number: 'R1', id: null },
      suffix: ' storniert',
    });
  });

  it('lässt frühere Einträge unverändert', () => {
    assert.deepEqual(
      sessionAuditLines(
        event({ before: { billingStatus: 'unbilled' }, after: { billingStatus: 'billed' } }),
      ),
      [{ text: 'Abrechnung: nicht abgerechnet → abgerechnet' }],
    );
  });
});
