import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  escapeLike,
  isCalendarDate,
  patientFieldError,
  todayInBerlin,
  type PatientDraft,
} from './patient-rules';

const today = '2026-12-14';

describe('Patientenfelder', () => {
  it('verlangt eine E-Mail', () => {
    assert.equal(patientFieldError(draft({ email: '' }), today), 'Die E-Mail-Adresse fehlt.');
    assert.equal(
      patientFieldError(draft({ email: 'ohne-domain' }), today),
      'Die E-Mail-Adresse ist ungültig.',
    );
  });

  it('lehnt ein Geburtsdatum in der Zukunft ab', () => {
    assert.equal(
      patientFieldError(draft({ birthDate: '2026-12-15' }), today),
      'Das Geburtsdatum liegt in der Zukunft.',
    );
    assert.equal(
      patientFieldError(draft({ birthDate: '2026-02-31' }), today),
      'Das Geburtsdatum ist ungültig.',
    );
    assert.equal(patientFieldError(draft({ birthDate: today }), today), null);
  });

  it('kennt nur die festgelegten Geschlechter', () => {
    assert.equal(patientFieldError(draft({ gender: '' }), today), 'Das Geschlecht fehlt.');
    assert.equal(
      patientFieldError(draft({ gender: 'unbekannt' }), today),
      'Das Geschlecht ist ungültig.',
    );
    assert.equal(patientFieldError(draft({ gender: 'keine_angabe' }), today), null);
  });

  it('lässt optionale Felder leer', () => {
    assert.equal(patientFieldError(draft({ phone: '', salutation: '', notes: '' }), today), null);
  });

  it('maskiert LIKE-Sonderzeichen', () => {
    assert.equal(escapeLike('100%_a\\b'), '100\\%\\_a\\\\b');
  });

  it('prüft Kalendertage und das Berliner Datum', () => {
    assert.equal(isCalendarDate('2024-02-29'), true);
    assert.equal(isCalendarDate('2023-02-29'), false);
    const berlin = todayInBerlin(new Date('2026-12-14T23:30:00.000Z'));
    assert.equal(berlin, '2026-12-15');
  });
});

function draft(overrides: Partial<PatientDraft>): PatientDraft {
  return {
    name: 'Anna Berger',
    salutation: 'Frau',
    street: 'Lindenweg',
    houseNumber: '4',
    postalCode: '10115',
    city: 'Berlin',
    email: 'anna.berger@praxis.test',
    phone: '030123456',
    birthDate: '1984-03-12',
    gender: 'weiblich',
    notes: '',
    ...overrides,
  };
}
