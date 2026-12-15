import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { buildEvent, parseEvent } from './ics';

describe('iCalendar', () => {
  it('schreibt und liest denselben Termin', () => {
    const startsAt = new Date('2026-12-20T09:00:00.000Z');
    const endsAt = new Date('2026-12-20T09:45:00.000Z');
    const body = buildEvent({
      uid: 'hp-1@praxis',
      startsAt,
      endsAt,
      title: 'Kontrolle, Nachsorge',
      location: 'Raum 2',
      notes: 'Zeile 1\nZeile 2',
      sequence: 3,
      now: new Date('2026-12-15T08:00:00.000Z'),
    });
    const parsed = parseEvent(body);
    assert.ok(parsed);
    assert.equal(parsed.uid, 'hp-1@praxis');
    assert.equal(parsed.summary, 'Kontrolle, Nachsorge');
    assert.equal(parsed.sequence, 3);
    assert.equal(parsed.startsAt.toISOString(), startsAt.toISOString());
    assert.equal(parsed.endsAt.toISOString(), endsAt.toISOString());
    assert.match(body, /DTSTART:20261220T090000Z/);
  });

  it('liest eine Berliner Ortszeit', () => {
    const parsed = parseEvent(`BEGIN:VCALENDAR
BEGIN:VEVENT
UID:hp-2@praxis
DTSTART;TZID=Europe/Berlin:20260720T100000
DTEND;TZID=Europe/Berlin:20260720T104500
SEQUENCE:1
SUMMARY:Sommer
END:VEVENT
END:VCALENDAR`);
    assert.ok(parsed);
    assert.equal(parsed.startsAt.toISOString(), '2026-07-20T08:00:00.000Z');
    assert.equal(parsed.endsAt.toISOString(), '2026-07-20T08:45:00.000Z');
  });
});
