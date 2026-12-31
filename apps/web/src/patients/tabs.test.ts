import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  PATIENT_TABS,
  documentTab,
  patientTabPath,
  tabFades,
  tabOf,
  tabAlignWhole,
  tabScrollEdges,
  tabScrollLeft,
} from './tabs';

describe('Patienten-Tabs', () => {
  it('behält Auswahl und Reihenfolge', () => {
    assert.deepEqual(
      PATIENT_TABS.map((tab) => tab.key),
      [
        'uebersicht',
        'termine',
        'sitzungen',
        'rechnungen',
        'anamnesen',
        'therapieplaene',
        'rezepte',
        'dokumente',
        'einwilligungen',
        'aenderungen',
      ],
    );
  });

  it('öffnet die Übersicht auch über bisherige Links', () => {
    assert.equal(PATIENT_TABS[0].label, 'Übersicht');
    assert.equal(tabOf(null, ''), 'uebersicht');
    assert.equal(tabOf('uebersicht', ''), 'uebersicht');
    assert.equal(tabOf('stammdaten', ''), 'uebersicht');
    assert.equal(tabOf('unbekannt', ''), 'uebersicht');
    assert.equal(tabOf('rechnungen', ''), 'rechnungen');
    assert.equal(tabOf('dokumente', ''), 'dokumente');
    assert.equal(tabOf(null, '#sitzungen'), 'sitzungen');
  });

  it('führt in den passenden Tab', () => {
    assert.equal(patientTabPath(4, 'sitzungen'), '/patienten/4?tab=sitzungen');
    assert.equal(patientTabPath('4', 'therapieplaene'), '/patienten/4?tab=therapieplaene');
    assert.equal(documentTab('prescription'), 'rezepte');
    assert.equal(documentTab('letter'), 'dokumente');
    assert.equal(documentTab(null), 'dokumente');
  });
});

describe('Scrollen der Tab-Leiste', () => {
  const bar = { scrollLeft: 0, clientWidth: 300, scrollWidth: 1000 };

  it('holt einen verdeckten Tab in den sichtbaren Bereich', () => {
    assert.equal(tabScrollLeft(bar, { left: 0, width: 100 }), 0);
    assert.equal(tabScrollLeft(bar, { left: 400, width: 100 }), 224);
    assert.equal(tabScrollLeft(bar, { left: 900, width: 100 }), 700);
    assert.equal(tabScrollLeft({ ...bar, scrollLeft: 600 }, { left: 200, width: 100 }), 176);
    assert.equal(tabScrollLeft(bar, { left: 300, width: 280 }), 290);
    assert.equal(tabScrollLeft(bar, { left: 300, width: 400 }), 300);
  });

  it('blendet den aktiven Tab nicht aus', () => {
    assert.deepEqual(tabFades(bar, { left: 100, width: 100 }), { before: 24, after: 24 });
    assert.deepEqual(tabFades(bar, { left: 10, width: 280 }), { before: 10, after: 10 });
    assert.deepEqual(tabFades(bar, { left: 500, width: 100 }), { before: 24, after: 24 });
  });

  it('meldet weitere Tabs an beiden Rändern', () => {
    assert.deepEqual(tabScrollEdges(bar), { before: false, after: true });
    assert.deepEqual(tabScrollEdges({ ...bar, scrollLeft: 700 }), { before: true, after: false });
    assert.deepEqual(tabScrollEdges({ ...bar, scrollWidth: 300 }), { before: false, after: false });
  });

  it('lässt keinen Tab am rechten Rand halb stehen', () => {
    const tabs = [
      { left: 0, width: 120 },
      { left: 120, width: 120 },
      { left: 240, width: 120 },
    ];
    assert.equal(tabAlignWhole({ ...bar, clientWidth: 300 }, tabs), 60);
    assert.equal(tabAlignWhole({ scrollLeft: 0, clientWidth: 200, scrollWidth: 360 }, tabs), 40);
  });
});
