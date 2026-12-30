import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { PATIENT_TABS, documentTab, patientTabPath, tabScrollEdges, tabScrollLeft } from './tabs';

describe('Patienten-Tabs', () => {
  it('behält Auswahl und Reihenfolge', () => {
    assert.deepEqual(
      PATIENT_TABS.map((tab) => tab.key),
      [
        'stammdaten',
        'termine',
        'sitzungen',
        'anamnesen',
        'therapieplaene',
        'rezepte',
        'dokumente',
        'einwilligungen',
        'aenderungen',
      ],
    );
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
    assert.equal(tabScrollLeft(bar, { left: 300, width: 400 }), 276);
  });

  it('meldet weitere Tabs an beiden Rändern', () => {
    assert.deepEqual(tabScrollEdges(bar), { before: false, after: true });
    assert.deepEqual(tabScrollEdges({ ...bar, scrollLeft: 700 }), { before: true, after: false });
    assert.deepEqual(tabScrollEdges({ ...bar, scrollWidth: 300 }), { before: false, after: false });
  });
});
