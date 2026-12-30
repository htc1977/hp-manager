import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  newestFirst,
  sessionExcerpt,
  sessionFieldError,
  sessionListError,
  storedDuration,
  sessionDraft,
  type SessionInput,
} from './session-rules';

const today = '2026-12-14';

describe('Sitzungsfelder', () => {
  it('verlangt Datum und genau eine Zeitangabe', () => {
    assert.equal(sessionFieldError(input({ date: '' }), today), 'Das Datum fehlt.');
    assert.equal(
      sessionFieldError(input({ date: '2026-02-31' }), today),
      'Das Datum ist ungültig.',
    );
    assert.equal(
      sessionFieldError(input({ date: '1899-12-31' }), today),
      'Das Datum ist ungültig.',
    );
    assert.equal(
      sessionFieldError(input({ date: '2026-12-15' }), today),
      'Das Datum liegt in der Zukunft.',
    );
    assert.equal(sessionFieldError(input({ date: today }), today), null);
  });

  it('lehnt fehlende, doppelte und unmögliche Zeiten ab', () => {
    assert.equal(
      sessionFieldError(input({ durationMinutes: null }), today),
      'Die Dauer oder die Uhrzeit fehlt.',
    );
    assert.equal(
      sessionFieldError(input({ durationMinutes: 0 }), today),
      'Die Dauer ist ungültig.',
    );
    assert.equal(
      sessionFieldError(input({ durationMinutes: 1441 }), today),
      'Die Dauer ist ungültig.',
    );
    assert.equal(
      sessionFieldError(input({ durationMinutes: 1.5 }), today),
      'Die Dauer ist ungültig.',
    );
    assert.equal(
      sessionFieldError(input({ durationMinutes: 60, startsAt: '09:00', endsAt: '10:00' }), today),
      'Dauer und Uhrzeit schließen sich aus.',
    );
    assert.equal(
      sessionFieldError(input({ durationMinutes: null, startsAt: '09:00', endsAt: null }), today),
      'Start und Ende gehören zusammen.',
    );
    assert.equal(
      sessionFieldError(
        input({ durationMinutes: null, startsAt: '25:00', endsAt: '26:00' }),
        today,
      ),
      'Die Uhrzeit ist ungültig.',
    );
    assert.equal(
      sessionFieldError(
        input({ durationMinutes: null, startsAt: '10:00', endsAt: '10:00' }),
        today,
      ),
      'Die Endzeit liegt nicht nach der Startzeit.',
    );
    assert.equal(
      sessionFieldError(
        input({ durationMinutes: null, startsAt: '11:00', endsAt: '10:00' }),
        today,
      ),
      'Die Endzeit liegt nicht nach der Startzeit.',
    );
  });

  it('rechnet die Dauer aus Start und Ende', () => {
    const draft = sessionDraft(
      input({ durationMinutes: null, startsAt: '09:15', endsAt: '10:00' }),
      'unbilled',
    );
    assert.equal(
      sessionFieldError(
        input({ durationMinutes: null, startsAt: '09:15', endsAt: '10:00' }),
        today,
      ),
      null,
    );
    assert.equal(storedDuration(draft), 45);
    assert.equal(draft.startsAt, '09:15');
  });

  it('verlangt Inhalt und kennt nur die beiden Status', () => {
    assert.equal(sessionFieldError(input({ content: '' }), today), 'Der Inhalt fehlt.');
    assert.equal(sessionFieldError(input({ content: '   ' }), today), 'Der Inhalt fehlt.');
    assert.equal(
      sessionFieldError(input({ content: 'a'.repeat(20_001) }), today),
      'Der Inhalt ist zu lang.',
    );
    assert.equal(
      sessionFieldError(input({ billingStatus: 'offen' }), today),
      'Der Abrechnungsstatus ist ungültig.',
    );
    assert.equal(sessionFieldError(input({ billingStatus: 'billed' }), today), null);
  });

  it('kürzt den Auszug und sortiert neueste zuerst', () => {
    assert.equal(sessionExcerpt('Zeile\n\nweiter'), 'Zeile weiter');
    assert.equal(sessionExcerpt('## Befund\n\n- **ruhig** und *warm*'), 'Befund · ruhig und warm');
    assert.equal(sessionExcerpt('Testsitzung #106 Rundung'), 'Testsitzung #106 Rundung');
    assert.equal(sessionExcerpt('# Überschrift\n_kursiv_ in a_b'), 'Überschrift kursiv in a_b');
    assert.equal(sessionExcerpt('a'.repeat(180)).length, 140);
    assert.equal(sessionExcerpt('a'.repeat(180)).endsWith('…'), true);

    const rows = [
      { id: 1, date: '2026-01-02', startsAt: null },
      { id: 2, date: '2026-01-02', startsAt: '09:00' },
      { id: 3, date: '2026-01-02', startsAt: '15:00' },
      { id: 4, date: '2026-03-01', startsAt: '08:00' },
    ].sort(newestFirst);
    assert.deepEqual(
      rows.map((row) => row.id),
      [4, 3, 2, 1],
    );
  });

  it('prüft den Zeitraum der Übersicht', () => {
    assert.equal(
      sessionListError({ from: '2026-02-31', to: null, billing: 'unbilled' }),
      'Der Zeitraum ist ungültig.',
    );
    assert.equal(
      sessionListError({ from: '2026-05-02', to: '2026-05-01', billing: 'unbilled' }),
      'Der Zeitraum ist ungültig.',
    );
    assert.equal(
      sessionListError({ from: '2026-05-01', to: '2026-05-02', billing: 'später' }),
      'Der Abrechnungsstatus ist ungültig.',
    );
    assert.equal(sessionListError({ from: null, to: null, billing: 'all' }), null);
  });
});

function input(overrides: Partial<SessionInput>): SessionInput {
  return {
    date: '2026-06-01',
    durationMinutes: 50,
    startsAt: null,
    endsAt: null,
    content: 'Befund',
    ...overrides,
  };
}
