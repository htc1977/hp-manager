import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { INVOICE_SORT, PATIENT_SORT, compareInvoiceNumbers } from '@hp/shared';
import {
  countLabel,
  fallbackPage,
  nextSort,
  opensRow,
  patchParams,
  readChoice,
  readDate,
  readId,
  readPage,
  readSort,
  sortPatch,
} from './list-state';

const p = (query: string) => new URLSearchParams(query);

describe('Listenstand in der Adresse', () => {
  it('behält andere Filter und springt bei Änderungen auf Seite 1', () => {
    const next = patchParams(p('payment=open&page=3'), { q: 'Müller' });
    assert.equal(next.get('payment'), 'open');
    assert.equal(next.get('q'), 'Müller');
    assert.equal(next.has('page'), false);
    assert.equal(patchParams(next, { page: '2' }).get('page'), '2');
    assert.equal(patchParams(p('page=2'), { page: '1' }).toString(), '');
  });

  it('lässt Voreinstellungen weg', () => {
    assert.equal(
      patchParams(p('billing=all'), { billing: 'unbilled' }, { billing: 'unbilled' }).toString(),
      '',
    );
    assert.deepEqual(sortPatch(PATIENT_SORT, { key: 'name', direction: 'asc' }), {
      sort: '',
      dir: '',
    });
    assert.deepEqual(sortPatch(PATIENT_SORT, { key: 'name', direction: 'desc' }), {
      sort: 'name',
      dir: 'desc',
    });
  });

  it('ignoriert ungültige Werte', () => {
    assert.equal(readPage(p('page=4')), 4);
    assert.equal(readPage(p('page=x')), 1);
    assert.deepEqual(readSort(INVOICE_SORT, p('sort=amount&dir=asc')), {
      key: 'amount',
      direction: 'asc',
    });
    assert.deepEqual(readSort(INVOICE_SORT, p('sort=foo')), INVOICE_SORT.fallback);
    assert.equal(readChoice(p('b=x'), 'b', ['a', 'c'], 'a'), 'a');
    assert.equal(readDate(p('from=2026-02-28'), 'from'), '2026-02-28');
    assert.equal(readDate(p('from=2026-02-31'), 'from'), '');
    assert.equal(readId(p('id=12'), 'id'), 12);
    assert.equal(readId(p('id=-1'), 'id'), null);
  });

  it('kehrt die Richtung beim zweiten Klick um', () => {
    const option = { key: 'amount', label: 'Betrag', first: 'desc' } as const;
    const first = nextSort(INVOICE_SORT.fallback, option);
    assert.deepEqual(first, { key: 'amount', direction: 'desc' });
    assert.deepEqual(nextSort(first, option), { key: 'amount', direction: 'asc' });
  });

  it('weicht hinter dem Ende auf die letzte Seite aus', () => {
    assert.equal(fallbackPage({ items: [], page: 9, total: 31, pageSize: 30 }), 2);
    assert.equal(fallbackPage({ items: [], page: 3, total: 0, pageSize: 30 }), 1);
    assert.equal(fallbackPage({ items: [], page: 1, total: 0, pageSize: 30 }), null);
  });

  it('unterscheidet Einzahl und Mehrzahl', () => {
    assert.equal(countLabel(1, 'Patient', 'Patienten'), '1 Patient');
    assert.equal(countLabel(15, 'Patient', 'Patienten'), '15 Patienten');
  });

  it('öffnet die Zeile nicht über Bedienelemente oder beim Markieren', () => {
    const target = (match: string | null) => ({
      closest: (selector: string) => (match && selector.includes(match) ? {} : null),
    });
    assert.equal(opensRow(target(null), ''), true);
    assert.equal(opensRow(target(null), 'Text'), false);
    assert.equal(opensRow(target('.row-control'), ''), false);
    assert.equal(opensRow(target('button'), ''), false);
  });

  it('ordnet Rechnungsnummern natürlich', () => {
    assert.deepEqual(['RE-2026-10', 'RE-2025-30', 'RE-2026-9'].sort(compareInvoiceNumbers), [
      'RE-2025-30',
      'RE-2026-9',
      'RE-2026-10',
    ]);
  });
});
