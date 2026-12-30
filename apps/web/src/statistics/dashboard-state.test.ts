import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { ASSISTENT_ROLE, HEILPRAKTIKER_ROLE } from '@hp/shared';
import { chartScale, homeActions, openPoints } from './dashboard-state';

describe('Tagesbereich der Startseite', () => {
  it('bietet Schnellaktionen nach Rolle an', () => {
    assert.deepEqual(
      homeActions(HEILPRAKTIKER_ROLE).map((action) => action.label),
      ['Termin anlegen', 'Patient anlegen', 'Rechnung erstellen'],
    );
    assert.deepEqual(
      homeActions(ASSISTENT_ROLE).map((action) => action.label),
      ['Termin anlegen', 'Patient anlegen'],
    );
  });

  it('verlinkt offene Punkte auf die gefilterten Listen', () => {
    assert.deepEqual(
      openPoints({ unbilledSessions: 3, openTasks: 2, openInvoices: 1 }).map((point) => [
        point.count,
        point.to,
      ]),
      [
        [3, '/sitzungen?billing=unbilled'],
        [2, '/aufgaben'],
        [1, '/rechnungen?payment=open'],
      ],
    );
  });
});

describe('Skala der Monatsgrafiken', () => {
  it('wählt runde Schritte', () => {
    assert.deepEqual(chartScale([0, 730]), { max: 800, ticks: [0, 200, 400, 600, 800] });
    assert.deepEqual(chartScale([100]), { max: 100, ticks: [0, 25, 50, 75, 100] });
    assert.deepEqual(chartScale([0.3]).ticks, [0, 0.1, 0.2, 0.3]);
  });

  it('deckt jeden Höchstwert ab', () => {
    for (const value of [0.1, 0.7, 1, 3.3, 9.99, 41, 1234.5, 250_000]) {
      const { max, ticks } = chartScale([value]);
      assert.ok(max >= value);
      assert.ok(ticks.length >= 3 && ticks.length <= 5, `${value}: ${ticks.join(',')}`);
    }
  });

  it('entfällt ohne Werte', () => {
    assert.deepEqual(chartScale([0, 0]), { max: 1, ticks: [] });
  });
});
