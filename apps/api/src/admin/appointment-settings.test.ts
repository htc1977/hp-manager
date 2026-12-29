import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { UnprocessableEntityException } from '@nestjs/common';
import { DEFAULT_CALENDAR_HOURS } from '@hp/shared';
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
});
