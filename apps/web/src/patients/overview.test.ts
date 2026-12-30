import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  ADMINISTRATOR_ROLE,
  ASSISTENT_ROLE,
  HEILPRAKTIKER_ROLE,
  type PatientAuditChange,
} from '@hp/shared';
import {
  auditPage,
  inactiveHint,
  invoiceAction,
  patientAppointmentsPath,
  previousRange,
  quickActions,
} from './overview';

const active = { id: 7, active: true, deletion: null };
const deletion = {
  requestedAt: '2026-12-01T10:00:00Z',
  purgeAfter: '2036-12-01',
  requestedBy: 'A',
};

describe('Schnellaktionen der Patientenakte', () => {
  it('wählen den Patienten vor', () => {
    assert.deepEqual(
      quickActions(active, HEILPRAKTIKER_ROLE).map((action) => action.to),
      ['/termine/neu?patientId=7', '/patienten/7/sitzungen/neu', '/rechnungen/neu?patientId=7'],
    );
    assert.equal(inactiveHint(quickActions(active, ADMINISTRATOR_ROLE)), null);
  });

  it('bieten Rechnungen nur berechtigten Rollen an', () => {
    assert.deepEqual(
      quickActions(active, ASSISTENT_ROLE).map((action) => action.label),
      ['Termin anlegen', 'Sitzung anlegen'],
    );
    assert.equal(invoiceAction(active, ASSISTENT_ROLE), null);
    assert.equal(invoiceAction(active, undefined), null);
  });

  it('sperren Termin und Rechnung bei inaktiven Patienten', () => {
    const actions = quickActions({ ...active, active: false }, ADMINISTRATOR_ROLE);
    assert.deepEqual(
      actions.map((action) => action.disabled),
      [true, false, true],
    );
    assert.match(inactiveHint(actions) ?? '', /„Termin anlegen“ und „Rechnung erstellen“ sind/);
  });

  it('entfallen bei vorgemerkter Löschung', () => {
    const locked = { ...active, active: false, deletion };
    assert.deepEqual(quickActions(locked, ADMINISTRATOR_ROLE), []);
    assert.equal(invoiceAction(locked, ADMINISTRATOR_ROLE), null);
  });
});

describe('Termine der Patientenakte', () => {
  const query = (range: 'upcoming' | 'past' | 'all') =>
    Object.fromEntries(
      new URL(patientAppointmentsPath(7, range, 2, '2027-01-01'), 'http://x').searchParams,
    );

  it('verlinkt den letzten Termin in die passende Auswahl', () => {
    assert.equal(previousRange('2026-12-30T08:00:00Z', '2026-12-30'), 'all');
    assert.equal(previousRange('2026-12-29T08:00:00Z', '2026-12-30'), 'past');
    assert.equal(previousRange(undefined, '2026-12-30'), 'past');
  });

  it('fragt kommende, vergangene und alle Termine ab', () => {
    assert.deepEqual(query('upcoming'), { patientId: '7', page: '2' });
    assert.deepEqual(query('past'), {
      patientId: '7',
      page: '2',
      upcoming: 'false',
      dir: 'desc',
      to: '2026-12-31',
    });
    assert.deepEqual(query('all'), { patientId: '7', page: '2', upcoming: 'false', dir: 'desc' });
  });
});

describe('Protokoll der Patientenakte', () => {
  const event = (id: number, at: string, kind: PatientAuditChange['kind'] = 'change') => ({
    id,
    actor: 'Verwaltung',
    at,
    kind,
    before: null,
    after: null,
  });
  const many = Array.from({ length: 45 }, (_, index) => event(index, '2026-12-10T10:00:00Z'));

  it('blättert mit 20 Einträgen und begrenzt die Seite', () => {
    const count = (page: number) =>
      auditPage(many, false, page).days.reduce((sum, day) => sum + day.events.length, 0);
    assert.equal(count(1), 20);
    assert.equal(count(3), 5);
    assert.equal(auditPage(many, false, 99).page, 3);
    assert.deepEqual(auditPage([], false, 4), { page: 1, total: 0, days: [] });
  });

  it('zeigt Zugriffe nur auf Wunsch', () => {
    const events = [event(2, '2026-12-10T10:00:00Z', 'access'), event(1, '2026-12-10T09:00:00Z')];
    assert.equal(auditPage(events, false, 1).total, 1);
    assert.equal(auditPage(events, true, 1).total, 2);
  });

  it('gruppiert nach dem Kalendertag in Berlin', () => {
    const events = [
      event(3, '2026-12-11T08:00:00Z'),
      event(2, '2026-12-10T23:30:00Z'),
      event(1, '2026-12-10T22:30:00Z'),
    ];
    assert.deepEqual(
      auditPage(events, false, 1).days.map((day) => [day.day, day.events.length]),
      [
        ['2026-12-11', 2],
        ['2026-12-10', 1],
      ],
    );
  });
});
