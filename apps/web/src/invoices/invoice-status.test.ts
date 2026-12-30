import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { InvoiceBadge } from './InvoiceBadge';
import {
  cancellationBadge,
  deliveryText,
  hasActiveFilters,
  listPaymentBadge,
  listSummary,
  reminderBadge,
  type InvoiceFilters,
} from './invoice-status';

const open = { paymentStatus: 'open', reminderStatus: 'open', cancellationStatus: null } as const;
const none: InvoiceFilters = {
  patientId: '',
  q: '',
  payment: 'all',
  reminder: 'all',
  from: '',
  to: '',
};

describe('Statusanzeige', () => {
  it('unterscheidet die Zahlungsstände in Text und Farbe', () => {
    const badges = [
      listPaymentBadge(open),
      listPaymentBadge({ ...open, paymentStatus: 'paid' }),
      listPaymentBadge({ ...open, cancellationStatus: 'cancelled' }),
      listPaymentBadge({ ...open, cancellationStatus: 'cancellation' }),
    ];
    assert.deepEqual(
      badges.map((badge) => badge.label),
      ['Offen', 'Bezahlt', 'Storniert', 'Storno'],
    );
    assert.equal(new Set(badges.map((badge) => badge.tone)).size, 4);
    assert.equal(badges[3]?.title, 'Stornorechnung');
    assert.equal(cancellationBadge('cancellation').label, 'Stornorechnung');
  });

  it('zeigt den vollen Namen der Stornorechnung als Tooltip', () => {
    const html = renderToStaticMarkup(
      createElement(InvoiceBadge, { badge: cancellationBadge('cancellation', true) }),
    );
    assert.match(html, /class="pill info nowrap" title="Stornorechnung"/);
  });

  it('zeigt bei bezahlten und stornierten Rechnungen keine offene Erinnerung', () => {
    assert.equal(reminderBadge(open)?.label, 'Offen');
    assert.equal(reminderBadge({ ...open, reminderStatus: 'sent' })?.label, 'Gesendet');
    assert.equal(reminderBadge({ ...open, paymentStatus: 'paid' })?.label, 'Erledigt');
    assert.equal(reminderBadge({ ...open, cancellationStatus: 'cancelled' }), null);
    assert.equal(reminderBadge({ ...open, cancellationStatus: 'cancellation' }), null);
  });

  it('nennt den Versandstatus', () => {
    assert.equal(deliveryText(null), 'Nicht per E-Mail gesendet');
    assert.equal(deliveryText('2026-12-30T09:15:00Z'), 'Per E-Mail gesendet am 30.12.2026, 10:15');
  });
});

describe('Rechnungsliste', () => {
  it('erkennt jeden aktiven Filter', () => {
    assert.equal(hasActiveFilters(none), false);
    assert.equal(hasActiveFilters({ ...none, q: '  ' }), false);
    const active: Partial<InvoiceFilters>[] = [
      { patientId: '3' },
      { q: 'RE' },
      { payment: 'open' },
      { reminder: 'sent' },
      { from: '2026-01-01' },
      { to: '2026-01-31' },
    ];
    for (const filter of active) assert.equal(hasActiveFilters({ ...none, ...filter }), true);
  });

  it('fasst Treffer und Summe zusammen', () => {
    assert.deepEqual(listSummary({ total: 1, sumAmount: '1234.50', excludedCount: 0 }), {
      count: '1 Rechnung',
      sum: '1.234,50 €',
      note: null,
    });
    const mixed = listSummary({ total: 5, sumAmount: '80.00', excludedCount: 2 });
    assert.equal(mixed.count, '5 Rechnungen');
    assert.match(mixed.note ?? '', /ohne stornierte/);
  });
});
