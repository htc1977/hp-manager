import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  addBerlinMinutes,
  appointmentDurationError,
  appointmentReminderDaysError,
  appointmentReminderDue,
  isoWeekOfBerlinDate,
  mondayOfIsoWeek,
  occupyingRange,
  parseWeekInput,
  rangesOverlap,
  weekInputValue,
} from '@hp/shared';

describe('Terminkalender', () => {
  it('erkennt überlappende Zeiträume und lässt angrenzende zu', () => {
    const start = new Date('2026-12-21T09:00:00.000Z');
    const end = new Date('2026-12-21T10:00:00.000Z');
    assert.equal(
      rangesOverlap(
        start,
        end,
        new Date('2026-12-21T09:30:00.000Z'),
        new Date('2026-12-21T10:30:00.000Z'),
      ),
      true,
    );
    assert.equal(
      rangesOverlap(
        start,
        end,
        new Date('2026-12-21T10:00:00.000Z'),
        new Date('2026-12-21T11:00:00.000Z'),
      ),
      false,
    );
  });

  it('nimmt bei externer Änderung die vorgeschlagene Zeit', () => {
    const occupying = occupyingRange({
      status: 'externally_changed',
      startsAt: '2026-12-21T09:00:00.000Z',
      endsAt: '2026-12-21T10:00:00.000Z',
      proposedStartsAt: '2026-12-22T11:00:00.000Z',
      proposedEndsAt: '2026-12-22T12:00:00.000Z',
    });
    assert.equal(occupying?.startsAt.toISOString(), '2026-12-22T11:00:00.000Z');
    assert.equal(
      occupyingRange({
        status: 'externally_deleted',
        startsAt: '2026-12-21T09:00:00.000Z',
        endsAt: '2026-12-21T10:00:00.000Z',
      }),
      null,
    );
  });

  it('rechnet ISO-Wochen und die Standarddauer in Europe/Berlin', () => {
    assert.deepEqual(isoWeekOfBerlinDate('2026-12-24'), { year: 2026, week: 52 });
    assert.equal(mondayOfIsoWeek(2026, 52), '2026-12-21');
    assert.equal(weekInputValue({ year: 2026, week: 52 }), '2026-W52');
    assert.deepEqual(parseWeekInput('2026-W52'), { year: 2026, week: 52 });
    assert.equal(mondayOfIsoWeek(2026, 53), '2026-12-28');
    assert.equal(addBerlinMinutes('2026-12-21T10:00', 60), '2026-12-21T11:00');
    assert.equal(addBerlinMinutes('2026-12-21T10:00', 45), '2026-12-21T10:45');
  });

  it('lehnt eine Standardlänge von 0 oder negativ ab', () => {
    assert.equal(appointmentDurationError(45), null);
    assert.match(appointmentDurationError(0) ?? '', /Standardlänge/);
    assert.match(appointmentDurationError(-15) ?? '', /Standardlänge/);
  });

  it('hält den Erinnerungszeitraum in ganzen Tagen', () => {
    assert.equal(appointmentReminderDaysError(2), null);
    assert.match(appointmentReminderDaysError(0) ?? '', /Erinnerungszeitraum/);
  });

  it('meldet die Erinnerung am konfigurierten Kalendertag in Europe/Berlin', () => {
    const start = new Date('2026-12-27T09:00:00.000Z');
    assert.equal(appointmentReminderDue(start, new Date('2026-12-24T12:00:00.000Z'), 2), false);
    assert.equal(appointmentReminderDue(start, new Date('2026-12-25T08:00:00.000Z'), 2), true);
    assert.equal(appointmentReminderDue(start, new Date('2026-12-27T09:00:00.000Z'), 2), false);
  });
});
