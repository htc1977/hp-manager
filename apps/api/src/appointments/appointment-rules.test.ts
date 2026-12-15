import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { caldavSyncSlot, parseAppointmentInstant } from '@hp/shared';
import { appointmentFieldError } from './appointment-rules';

const valid = {
  patientId: 1,
  title: 'Kontrolle',
  startsAt: '2026-12-20T10:00',
  endsAt: '2026-12-20T10:45',
  location: '',
  notes: '',
};

describe('Terminregeln', () => {
  it('nimmt eine Berliner Uhrzeit im Winter als UTC minus eine Stunde', () => {
    assert.equal(
      parseAppointmentInstant('2026-12-20T10:00')?.toISOString(),
      '2026-12-20T09:00:00.000Z',
    );
    assert.equal(
      parseAppointmentInstant('2026-07-20T10:00')?.toISOString(),
      '2026-07-20T08:00:00.000Z',
    );
    assert.equal(parseAppointmentInstant('2026-03-29T02:30'), null);
  });

  it('lehnt Ende vor Beginn und mehr als 24 Stunden ab', () => {
    assert.equal(appointmentFieldError(valid), null);
    assert.equal(
      appointmentFieldError({ ...valid, endsAt: '2026-12-20T10:00' }),
      'Das Ende liegt nicht nach dem Beginn.',
    );
    assert.equal(
      appointmentFieldError({ ...valid, endsAt: '2026-12-21T10:01' }),
      'Ein Termin dauert höchstens 24 Stunden.',
    );
    assert.equal(appointmentFieldError({ ...valid, title: '  ' }), 'Der Titel fehlt.');
  });

  it('bildet denselben 15-Minuten-Slot', () => {
    assert.equal(caldavSyncSlot(new Date('2026-12-20T09:07:00.000Z')), '2026-12-20T10:00');
    assert.equal(caldavSyncSlot(new Date('2026-12-20T09:15:00.000Z')), '2026-12-20T10:15');
  });
});
