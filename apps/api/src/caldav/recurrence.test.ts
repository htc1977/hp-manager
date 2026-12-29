import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { parseCalendar } from './ics';
import { expandOccurrences } from './recurrence';

describe('Wiederholungen', () => {
  it('löst eine wöchentliche Wiederholung im Fenster auf', () => {
    const parsed = parseCalendar(`BEGIN:VCALENDAR
BEGIN:VEVENT
UID:fremd-woche
DTSTART;TZID=Europe/Berlin:20261207T100000
DTEND;TZID=Europe/Berlin:20261207T110000
SUMMARY:Fortbildung
RRULE:FREQ=WEEKLY;COUNT=3
END:VEVENT
END:VCALENDAR`);
    assert.equal(parsed.ok, true);
    if (!parsed.ok) return;
    const items = expandOccurrences(
      parsed.events,
      new Date('2026-12-01T00:00:00.000Z'),
      new Date('2027-01-01T00:00:00.000Z'),
    );
    assert.equal(items.length, 3);
    assert.equal(items[0]?.startsAt.toISOString(), '2026-12-07T09:00:00.000Z');
    assert.equal(items[1]?.startsAt.toISOString(), '2026-12-14T09:00:00.000Z');
  });

  it('lässt EXDATE aus und übernimmt RECURRENCE-ID', () => {
    const parsed = parseCalendar(`BEGIN:VCALENDAR
BEGIN:VEVENT
UID:fremd-ex
DTSTART;TZID=Europe/Berlin:20261207T100000
DTEND;TZID=Europe/Berlin:20261207T110000
SUMMARY:Serie
RRULE:FREQ=WEEKLY;COUNT=3
EXDATE;TZID=Europe/Berlin:20261214T100000
END:VEVENT
BEGIN:VEVENT
UID:fremd-ex
RECURRENCE-ID;TZID=Europe/Berlin:20261221T100000
DTSTART;TZID=Europe/Berlin:20261221T140000
DTEND;TZID=Europe/Berlin:20261221T150000
SUMMARY:Verschoben
END:VEVENT
END:VCALENDAR`);
    assert.equal(parsed.ok, true);
    if (!parsed.ok) return;
    const items = expandOccurrences(
      parsed.events,
      new Date('2026-12-01T00:00:00.000Z'),
      new Date('2027-01-01T00:00:00.000Z'),
    );
    assert.equal(items.length, 2);
    assert.equal(
      items.some((item) => item.startsAt.toISOString() === '2026-12-14T09:00:00.000Z'),
      false,
    );
    assert.equal(
      items.some((item) => item.startsAt.toISOString() === '2026-12-21T13:00:00.000Z'),
      true,
    );
  });
});
