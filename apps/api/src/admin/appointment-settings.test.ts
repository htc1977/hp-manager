import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { UnprocessableEntityException } from '@nestjs/common';
import {
  calendarDayDraftErrors,
  calendarHoursChanged,
  DEFAULT_CALENDAR_HOURS,
  withCalendarHoursDraft,
} from '@hp/shared';
import { normalize } from './appointment-settings.service';

describe('Termineinstellungen', () => {
  it('nimmt gültige Werte an', () => {
    assert.deepEqual(
      normalize({
        defaultDurationMinutes: 45,
        reminderDays: 2,
        calendarHours: DEFAULT_CALENDAR_HOURS,
      }),
      {
        defaultDurationMinutes: 45,
        reminderDays: 2,
        calendarHours: DEFAULT_CALENDAR_HOURS,
      },
    );
  });

  it('lehnt ein Ende vor dem Beginn ab', () => {
    const hours = DEFAULT_CALENDAR_HOURS.map((day) =>
      day.weekday === 1 ? { ...day, start: '18:00', end: '08:00' } : day,
    );
    assert.throws(
      () => normalize({ defaultDurationMinutes: 45, reminderDays: 2, calendarHours: hours }),
      UnprocessableEntityException,
    );
  });

  it('lehnt eine Standardlänge von 0 oder negativ ab', () => {
    assert.throws(
      () => normalize({ defaultDurationMinutes: 0, reminderDays: 1 }),
      UnprocessableEntityException,
    );
    assert.throws(
      () => normalize({ defaultDurationMinutes: -10, reminderDays: 1 }),
      UnprocessableEntityException,
    );
  });

  describe('Abschnitt Kalenderzeiten', () => {
    const stored = {
      defaultDurationMinutes: 45,
      reminderDays: 2,
      calendarHours: DEFAULT_CALENDAR_HOURS,
    };
    const monday = DEFAULT_CALENDAR_HOURS[0]!;
    const withMonday = (change: Partial<typeof monday>) =>
      DEFAULT_CALENDAR_HOURS.map((day) => (day.weekday === 1 ? { ...day, ...change } : day));

    it('übernimmt Zeiten und geschlossene Tage und lässt die übrigen Werte stehen', () => {
      const draft = withMonday({ start: '0830' }).map((day) =>
        day.weekday === 7 ? { ...day, closed: true } : day,
      );
      const next = withCalendarHoursDraft(stored, draft);
      assert.ok(next);
      assert.equal(next.defaultDurationMinutes, 45);
      assert.equal(next.reminderDays, 2);
      assert.equal(next.calendarHours[0]?.start, '08:30');
      assert.equal(next.calendarHours[6]?.closed, true);
      assert.deepEqual(normalize(next), next);
    });

    it('meldet ungültige Entwürfe am Feld und speichert sie nicht', () => {
      assert.match(calendarDayDraftErrors({ ...monday, start: '25:99' }).start ?? '', /HH:MM/);
      assert.match(
        calendarDayDraftErrors({ ...monday, start: '18:00', end: '08:00' }).end ?? '',
        /nach dem Beginn/,
      );
      assert.equal(withCalendarHoursDraft(stored, withMonday({ end: 'abc' })), null);
      assert.equal(withCalendarHoursDraft(stored, withMonday({ end: '06:00' })), null);
    });

    it('behält bei einem geschlossenen Tag mit ungültiger Eingabe die gespeicherte Zeit', () => {
      const next = withCalendarHoursDraft(stored, withMonday({ closed: true, start: 'x' }));
      assert.deepEqual(next?.calendarHours[0], { ...monday, closed: true });
    });

    it('erkennt ungespeicherte Änderungen', () => {
      assert.equal(
        calendarHoursChanged(stored.calendarHours, withMonday({ start: '0700' })),
        false,
      );
      assert.equal(calendarHoursChanged(stored.calendarHours, withMonday({ start: '0' })), true);
      assert.equal(calendarHoursChanged(stored.calendarHours, withMonday({ closed: true })), true);
    });
  });
});
