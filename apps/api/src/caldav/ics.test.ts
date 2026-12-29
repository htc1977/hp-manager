import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { buildEvent, parseCalendar, parseEvent, parseEventResult } from './ics';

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

  it('liest grommunio mit Windows-Zeitzone und VTIMEZONE', () => {
    const winter = parseEvent(grommunio('20261230T100000', '20261230T104500'));
    assert.ok(winter);
    assert.equal(winter.startsAt.toISOString(), '2026-12-30T09:00:00.000Z');
    assert.equal(winter.endsAt.toISOString(), '2026-12-30T09:45:00.000Z');
    const summer = parseEvent(grommunio('20260720T100000', '20260720T104500'));
    assert.ok(summer);
    assert.equal(summer.startsAt.toISOString(), '2026-07-20T08:00:00.000Z');
    assert.equal(summer.endsAt.toISOString(), '2026-07-20T08:45:00.000Z');
  });

  it('liest eine Outlook-Anzeigezone mit Doppelpunkt im Parameter', () => {
    const parsed = parseEvent(`BEGIN:VCALENDAR
BEGIN:VEVENT
UID:hp-outlook@praxis
DTSTART;TZID="(UTC+01:00) Amsterdam, Berlin, Bern, Rome, Stockholm, Vienna":20261230T100000
DTEND;TZID="(UTC+01:00) Amsterdam, Berlin, Bern, Rome, Stockholm, Vienna":20261230T104500
SUMMARY:Outlook
END:VEVENT
END:VCALENDAR`);
    assert.ok(parsed);
    assert.equal(parsed.startsAt.toISOString(), '2026-12-30T09:00:00.000Z');
    assert.equal(parsed.endsAt.toISOString(), '2026-12-30T09:45:00.000Z');
  });

  it('normalisiert eine Mozilla-TZID', () => {
    const parsed = parseEvent(`BEGIN:VCALENDAR
BEGIN:VEVENT
UID:hp-mozilla@praxis
DTSTART;TZID=/mozilla.org/20050126_1/Europe/Berlin:20261230T100000
DTEND;TZID=/mozilla.org/20050126_1/Europe/Berlin:20261230T104500
SUMMARY:Mozilla
END:VEVENT
END:VCALENDAR`);
    assert.ok(parsed);
    assert.equal(parsed.startsAt.toISOString(), '2026-12-30T09:00:00.000Z');
  });

  it('lässt VALARM die Werte des VEVENT nicht überschreiben', () => {
    const parsed = parseEvent(`BEGIN:VCALENDAR
BEGIN:VEVENT
BEGIN:VALARM
UID:alarm-uid
DURATION:PT15M
SUMMARY:Alarm
ACTION:DISPLAY
END:VALARM
UID:hp-alarm@praxis
DTSTART:20261230T090000Z
DURATION:+PT45M
SUMMARY:Behandlung
END:VEVENT
END:VCALENDAR`);
    assert.ok(parsed);
    assert.equal(parsed.uid, 'hp-alarm@praxis');
    assert.equal(parsed.summary, 'Behandlung');
    assert.equal(parsed.startsAt.toISOString(), '2026-12-30T09:00:00.000Z');
    assert.equal(parsed.endsAt.toISOString(), '2026-12-30T09:45:00.000Z');
  });

  it('liest eine gefaltete Zeile mit VALUE=DATE-TIME und DURATION:+PT45M', () => {
    const parsed = parseEvent(`BEGIN:VCALENDAR
BEGIN:VEVENT
UID:hp-fold@praxis
DTSTART;VALUE=DATE-TIME;TZID=Europe/Berlin:20261230T100
 000
DURATION:+PT45M
SUMMARY:Faltung
END:VEVENT
END:VCALENDAR`);
    assert.ok(parsed);
    assert.equal(parsed.startsAt.toISOString(), '2026-12-30T09:00:00.000Z');
    assert.equal(parsed.endsAt.toISOString(), '2026-12-30T09:45:00.000Z');
  });

  it('nennt den konkreten Grund, wenn das ICS ungültig ist', () => {
    const missing = parseEventResult('BEGIN:VCALENDAR\nEND:VCALENDAR');
    assert.equal(missing.ok, false);
    if (!missing.ok) assert.match(missing.reason, /kein VEVENT/);
    const zone = parseEventResult(`BEGIN:VCALENDAR
BEGIN:VEVENT
UID:hp-zone@praxis
DTSTART;TZID=UnbekannteZone:20261230T100000
DTEND;TZID=UnbekannteZone:20261230T104500
END:VEVENT
END:VCALENDAR`);
    assert.equal(zone.ok, false);
    if (!zone.ok) assert.match(zone.reason, /unbekannte Zeitzone „UnbekannteZone“/);
  });

  it('liest RRULE, STATUS und TRANSP für den Import', () => {
    const parsed = parseCalendar(`BEGIN:VCALENDAR
BEGIN:VEVENT
UID:fremd-1
DTSTART;VALUE=DATE:20261230
DTEND;VALUE=DATE:20261231
SUMMARY:Urlaub
RRULE:FREQ=WEEKLY;COUNT=2
STATUS:CONFIRMED
TRANSP:TRANSPARENT
END:VEVENT
END:VCALENDAR`);
    assert.equal(parsed.ok, true);
    if (!parsed.ok) return;
    assert.equal(parsed.events[0]?.allDay, true);
    assert.equal(parsed.events[0]?.rrule, 'FREQ=WEEKLY;COUNT=2');
    assert.equal(parsed.events[0]?.transp, 'TRANSPARENT');
  });
});

function grommunio(start: string, end: string): string {
  return `BEGIN:VCALENDAR
BEGIN:VTIMEZONE
TZID:W. Europe Standard Time
BEGIN:STANDARD
DTSTART:16011028T030000
RRULE:FREQ=YEARLY;BYDAY=-1SU;BYMONTH=10
TZOFFSETFROM:+0200
TZOFFSETTO:+0100
END:STANDARD
BEGIN:DAYLIGHT
DTSTART:16010325T020000
RRULE:FREQ=YEARLY;BYDAY=-1SU;BYMONTH=3
TZOFFSETFROM:+0100
TZOFFSETTO:+0200
END:DAYLIGHT
END:VTIMEZONE
BEGIN:VEVENT
UID:hp-grommunio@praxis
DTSTART;TZID="W. Europe Standard Time":${start}
DTEND;TZID="W. Europe Standard Time":${end}
SUMMARY:Akupunktur
END:VEVENT
END:VCALENDAR`;
}
