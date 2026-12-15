import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  capacityMinutes,
  daysInMonth,
  daysInYear,
  groupTreatments,
  utilizationPercent,
} from './statistics-rules';

describe('Auslastung und Behandlungen', () => {
  it('kennt Schaltjahre und die anteilige Kapazität', () => {
    assert.equal(daysInMonth(2024, 2), 29);
    assert.equal(daysInMonth(2026, 2), 28);
    assert.equal(daysInYear(2024), 366);
    assert.equal(daysInYear(2026), 365);
    assert.equal(capacityMinutes(2400, 7), 2400);
    assert.equal(capacityMinutes(0, 30), 0);
  });

  it('rundet die Auslastung auf eine Nachkommastelle', () => {
    assert.equal(utilizationPercent(0, 2400), 0);
    assert.equal(utilizationPercent(1200, 2400), 50);
    assert.equal(utilizationPercent(1, 3), 33.3);
  });

  it('fasst Titel ohne Groß- und Kleinschreibung zusammen und kürzt auf acht', () => {
    const titles = [
      'Akupunktur',
      'akupunktur',
      'Osteopathie',
      '  ',
      'Gespräch',
      'gespräch ',
      'Massage',
      'A',
      'B',
      'C',
      'D',
      'E',
    ];
    const grouped = groupTreatments(titles);
    assert.equal(grouped.find((item) => item.title === 'Akupunktur')?.count, 2);
    assert.equal(
      grouped.find((item) => item.title.toLocaleLowerCase('de-DE') === 'gespräch')?.count,
      2,
    );
    assert.equal(
      grouped.some((item) => item.title === 'Osteopathie'),
      false,
    );
    assert.equal(grouped.length, 8);
    const tied = groupTreatments(['Beta', 'Alpha']);
    assert.deepEqual(
      tied.map((item) => item.title),
      ['Alpha', 'Beta'],
    );
  });
});
