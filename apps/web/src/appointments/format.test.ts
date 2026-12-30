import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { calendarCaption, formatAppointmentTimeRange, formatWeekdayDate } from './format';
import { badgeText, openTasksText, tasksLabel } from './task-count';

describe('Kopfzeile des Kalenders', () => {
  it('nennt in der Tagesansicht den gewählten Tag mit Wochentag', () => {
    assert.equal(
      calendarCaption('day', 3, '2027-01-18', '2027-01-24', '2027-01-18'),
      'Montag, 18.01.2027',
    );
    assert.equal(formatWeekdayDate('2027-03-28'), 'Sonntag, 28.03.2027');
    assert.equal(formatWeekdayDate('unbekannt'), 'unbekannt');
  });

  it('nennt in der Wochenansicht die Kalenderwoche', () => {
    assert.equal(
      calendarCaption('week', 3, '2027-01-18', '2027-01-24', '2027-01-18'),
      'KW 3 · 18.01.2027–24.01.2027',
    );
    assert.equal(calendarCaption('week', 3, null, null, null), 'KW 3');
  });

  it('zeigt Uhrzeiten in Berliner Zeit', () => {
    assert.equal(
      formatAppointmentTimeRange('2027-01-18T08:00:00Z', '2027-01-18T09:30:00Z'),
      '09:00–10:30',
    );
  });
});

describe('Zähler der Kalenderkonflikte', () => {
  it('nennt die Anzahl nur bei offenen Einträgen', () => {
    assert.equal(tasksLabel(0), 'Kalenderkonflikte');
    assert.equal(tasksLabel(2), 'Kalenderkonflikte, 2 offen');
    assert.equal(openTasksText(1), '1 offener Kalenderkonflikt');
    assert.equal(openTasksText(3), '3 offene Kalenderkonflikte');
    assert.equal(badgeText(7), '7');
    assert.equal(badgeText(120), '99+');
  });
});
