import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { UnprocessableEntityException } from '@nestjs/common';
import { normalize } from './appointment-settings.service';

describe('Termineinstellungen', () => {
  it('nimmt gültige Werte an', () => {
    assert.deepEqual(normalize({ defaultDurationMinutes: 45, reminderDays: 2 }), {
      defaultDurationMinutes: 45,
      reminderDays: 2,
    });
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
