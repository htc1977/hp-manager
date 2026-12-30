import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { CUSTOM_SALUTATION, salutationChoice } from '../patients/salutation';
import {
  CHOICE_MESSAGE,
  MISSING_MESSAGE,
  emailError,
  endError,
  fieldMessage,
  pastDateError,
  retentionYears,
  type FieldState,
} from './validation';

const field = (change: Partial<FieldState>): FieldState => ({
  type: 'text',
  value: 'x',
  required: false,
  validity: {},
  ...change,
});

describe('Prüfung am Feld', () => {
  it('lässt gültige Felder durch', () => {
    assert.equal(fieldMessage(field({ required: true })), null);
    assert.equal(fieldMessage(field({ value: '' })), null);
  });

  it('meldet fehlende Angaben auf Deutsch', () => {
    const missing = { required: true, value: '', validity: { valueMissing: true } };
    assert.equal(fieldMessage(field(missing)), MISSING_MESSAGE);
    assert.equal(fieldMessage(field({ ...missing, type: 'select-one' })), CHOICE_MESSAGE);
    assert.equal(fieldMessage(field({ required: true, value: '   ' })), MISSING_MESSAGE);
    assert.equal(fieldMessage(field({ required: true, type: 'password', value: ' ' })), null);
  });

  it('übersetzt Format-, Längen- und Grenzfehler', () => {
    assert.match(
      fieldMessage(field({ type: 'email', validity: { typeMismatch: true } })) ?? '',
      /gültige E-Mail-Adresse/,
    );
    assert.equal(
      fieldMessage(field({ validity: { patternMismatch: true }, patternMessage: 'Eigene' })),
      'Eigene',
    );
    assert.equal(
      fieldMessage(field({ validity: { tooShort: true }, minLength: 8 })),
      'Bitte mindestens 8 Zeichen eingeben.',
    );
    assert.equal(
      fieldMessage(field({ type: 'number', validity: { rangeOverflow: true }, max: '1440' })),
      'Bitte höchstens 1440 eingeben.',
    );
    assert.equal(
      fieldMessage(field({ type: 'date', validity: { rangeUnderflow: true }, min: '1900-01-01' })),
      'Bitte kein Datum vor dem 01.01.1900 wählen.',
    );
    assert.equal(
      fieldMessage(field({ type: 'number', validity: { stepMismatch: true } })),
      'Bitte eine ganze Zahl eingeben.',
    );
    assert.equal(
      fieldMessage(field({ type: 'number', validity: { badInput: true } })),
      'Bitte eine Zahl eingeben.',
    );
    assert.equal(fieldMessage(field({ custom: 'Eigener Fehler' })), 'Eigener Fehler');
  });

  it('prüft E-Mail, Datum und Zeitraum wie die API', () => {
    assert.equal(emailError(''), null);
    assert.equal(emailError('a@praxis.test'), null);
    assert.ok(emailError('a@praxis'));
    assert.equal(pastDateError('2026-12-30', '2026-12-30', 'Das Datum'), null);
    assert.equal(
      pastDateError('2026-12-31', '2026-12-30', 'Das Datum'),
      'Das Datum liegt in der Zukunft.',
    );
    assert.equal(endError('09:00', '10:00'), undefined);
    assert.equal(endError('09:00', ''), undefined);
    assert.ok(endError('10:00', '10:00'));
  });

  it('rechnet die Aufbewahrungsfrist in Jahre um', () => {
    assert.equal(retentionYears(3650), '3650 Tage ≈ 10 Jahre');
    assert.equal(retentionYears(365), '365 Tage ≈ 1 Jahr');
    assert.equal(retentionYears(548), '548 Tage ≈ 1,5 Jahre');
    assert.equal(retentionYears(1), '1 Tag, weniger als 0,1 Jahre');
    assert.equal(retentionYears(0), null);
    assert.equal(retentionYears(36501), null);
  });
});

describe('Anrede', () => {
  it('behält gespeicherte Anreden außerhalb der Auswahl', () => {
    assert.equal(salutationChoice(''), '');
    assert.equal(salutationChoice('Frau'), 'Frau');
    assert.equal(salutationChoice('Herr'), 'Herr');
    assert.equal(salutationChoice('Dr.'), CUSTOM_SALUTATION);
    assert.equal(salutationChoice('frau'), CUSTOM_SALUTATION);
  });

  it('bleibt beim Tippen in der freien Eingabe', () => {
    assert.equal(salutationChoice('', true), CUSTOM_SALUTATION);
    assert.equal(salutationChoice('Herr', true), CUSTOM_SALUTATION);
  });
});
