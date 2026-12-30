import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { UnsavedGuard, hasChanged, snapshot, withDefaults } from './unsaved-guard';

const at = (pathname: string, search = '') => ({ pathname, search });

describe('Schutz vor ungespeicherten Änderungen', () => {
  it('lässt die Navigation ohne Änderungen frei', () => {
    assert.equal(new UnsavedGuard().shouldBlock(at('/patienten/1'), at('/termine')), false);
  });

  it('fragt beim Seitenwechsel und beim Tab-Wechsel nach', () => {
    const guard = new UnsavedGuard();
    guard.mark('form', true);
    assert.equal(guard.shouldBlock(at('/patienten/1'), at('/termine')), true);
    assert.equal(guard.shouldBlock(at('/patienten/1'), at('/patienten/1', '?tab=termine')), true);
    assert.equal(guard.shouldBlock(at('/patienten/1'), at('/patienten/1')), false);
  });

  it('hält die Weiterleitung zur Anmeldung nicht auf', () => {
    const guard = new UnsavedGuard();
    guard.mark('form', true);
    assert.equal(
      guard.shouldBlock(at('/patienten/1'), at('/login', '?next=%2Fpatienten%2F1')),
      false,
    );
  });

  it('setzt beim Verwerfen die Eingaben zurück', () => {
    const guard = new UnsavedGuard();
    let resets = 0;
    guard.mark('form', true, () => (resets += 1));
    guard.mark('admin', true);
    guard.discard();
    assert.equal(resets, 1);
    assert.equal(guard.hasChanges, false);
  });

  it('gibt nach dem Speichern sofort frei, ohne zurückzusetzen', () => {
    const guard = new UnsavedGuard();
    let resets = 0;
    guard.mark('form', true, () => (resets += 1));
    guard.release();
    assert.equal(guard.shouldBlock(at('/patienten/neu'), at('/patienten/7')), false);
    assert.equal(resets, 0);
  });
});

describe('Vergleich mit dem gespeicherten Stand', () => {
  const draft = { title: 'Befund', content: 'Text' };

  it('erkennt Änderungen und deren Rücknahme', () => {
    const saved = snapshot(draft);
    assert.equal(hasChanged({ ...draft }, saved), false);
    assert.equal(hasChanged({ ...draft, content: 'Text!' }, saved), true);
  });

  it('wertet nachgeladene Vorgaben nicht als Änderung', () => {
    const saved = withDefaults(snapshot(draft), { content: 'Vorgabe' });
    assert.equal(hasChanged({ ...draft, content: 'Vorgabe' }, saved), false);
    assert.equal(hasChanged({ title: 'Neu', content: 'Vorgabe' }, saved), true);
  });
});
