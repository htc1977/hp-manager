import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { PATIENT_TABS, documentTab, patientTabPath } from './tabs';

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
