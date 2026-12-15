import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { canAdminister, canErasePatients, canIssueInvoices, canManageUsers } from '@hp/shared';
import {
  addCalendarDays,
  consentError,
  privacySettingsError,
  processorError,
} from './privacy-rules';

describe('Frist und Einwilligung', () => {
  it('legt das Fristende um die Aufbewahrung nach heute', () => {
    assert.equal(addCalendarDays('2026-12-15', 3650), '2036-12-12');
    assert.equal(addCalendarDays('2024-02-28', 1), '2024-02-29');
    assert.equal(addCalendarDays('2026-12-31', 1), '2027-01-01');
  });

  it('verlangt Betreff, Version und eine bekannte Entscheidung', () => {
    assert.equal(
      consentError({ subject: '', version: '1', decision: 'granted' }),
      'Der Betreff fehlt.',
    );
    assert.equal(
      consentError({ subject: 'Datenschutz', version: '', decision: 'granted' }),
      'Die Version fehlt.',
    );
    assert.equal(
      consentError({ subject: 'Datenschutz', version: '1.0', decision: 'maybe' }),
      'Die Entscheidung ist ungültig.',
    );
    assert.equal(
      consentError({ subject: 'Datenschutz', version: '1.0', decision: 'granted' }),
      null,
    );
  });

  it('begrenzt Frist und Wochenkapazität', () => {
    assert.match(
      privacySettingsError({ retentionDays: 0, weeklyCapacityMinutes: 2400 }) ?? '',
      /Aufbewahrung/,
    );
    assert.match(
      privacySettingsError({ retentionDays: 30, weeklyCapacityMinutes: 10 }) ?? '',
      /Wochenkapazität/,
    );
    assert.equal(privacySettingsError({ retentionDays: 30, weeklyCapacityMinutes: 2400 }), null);
  });

  it('prüft den Verarbeiter', () => {
    assert.equal(
      processorError({ name: 'Labor', purpose: 'Befund', contractedOn: '2026-13-01', notes: '' }),
      'Das Vertragsdatum ist ungültig.',
    );
    assert.equal(
      processorError({ name: 'Labor', purpose: 'Befund', contractedOn: '2026-01-02', notes: '' }),
      null,
    );
  });
});

describe('Rollen', () => {
  it('trennt Administration, Löschung und Rechnungsausstellung', () => {
    assert.equal(canAdminister('administrator'), true);
    assert.equal(canAdminister('heilpraktiker'), false);
    assert.equal(canManageUsers('assistent'), false);
    assert.equal(canErasePatients('heilpraktiker'), true);
    assert.equal(canErasePatients('assistent'), false);
    assert.equal(canIssueInvoices('assistent'), false);
    assert.equal(canIssueInvoices('heilpraktiker'), true);
  });
});
