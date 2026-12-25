import { useEffect, useMemo, useState } from 'react';
import {
  addCalendarDays,
  isoWeekOfBerlinDate,
  mondayOfIsoWeek,
  parseAppointmentInstant,
  parseWeekInput,
  rangesOverlap,
  todayInBerlin,
  weekInputValue,
  type AppointmentCalendarItem,
  type IsoWeek,
} from '@hp/shared';
import { ApiError, api } from '../api';

const SLOT_MINUTES = 30;
const DEFAULT_START_HOUR = 7;
const DEFAULT_END_HOUR = 20;
const PX_PER_MINUTE = 1.15;
const WEEKDAYS = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];

export function AppointmentWeekCalendar({
  startsAt,
  endsAt,
  excludeId,
  draftLabel = 'Neuer Termin',
  view = 'week',
  onPick,
  onOpen,
  onItems,
}: {
  startsAt: string;
  endsAt: string;
  excludeId?: number;
  draftLabel?: string;
  view?: 'week' | 'day';
  onPick: (localStart: string) => void;
  onOpen?: (id: number) => void;
  onItems?: (items: AppointmentCalendarItem[]) => void;
}) {
  const today = todayInBerlin();
  const [week, setWeek] = useState<IsoWeek>(() => weekFromStart(startsAt, today));
  const [dayIndex, setDayIndex] = useState(() =>
    dayIndexInWeek(weekFromStart(startsAt, today), today),
  );
  const [items, setItems] = useState<AppointmentCalendarItem[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const monday = mondayOfIsoWeek(week.year, week.week);
  const sunday = monday ? addCalendarDays(monday, 6) : null;
  const days = useMemo(
    () =>
      monday
        ? Array.from({ length: 7 }, (_, index) => addCalendarDays(monday, index) ?? monday)
        : [],
    [monday],
  );

  useEffect(() => {
    const next = weekFromStart(startsAt, today);
    setWeek((current) =>
      current.year === next.year && current.week === next.week ? current : next,
    );
  }, [startsAt, today]);

  useEffect(() => {
    if (!monday) return;
    setDayIndex((current) => {
      const date = addCalendarDays(monday, current);
      if (date && isoWeekOfBerlinDate(date)?.week === week.week) return current;
      return dayIndexInWeek(week, today);
    });
  }, [monday, today, week]);

  useEffect(() => {
    if (!monday || !sunday) return;
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    api<{ items: AppointmentCalendarItem[] }>(
      `/api/appointments/calendar?from=${monday}&to=${sunday}`,
      { signal: controller.signal },
    )
      .then((result) => {
        setItems(result.items);
        onItems?.(result.items);
      })
      .catch((caught: unknown) => {
        if (caught instanceof DOMException && caught.name === 'AbortError') return;
        setItems([]);
        setError(
          caught instanceof ApiError ? caught.message : 'Die Kalenderansicht ist nicht erreichbar.',
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [monday, sunday, onItems]);

  const draft = draftRange(startsAt, endsAt);
  const hours = visibleHours(items, draft);
  const conflicts = draft
    ? items.filter((item) => item.id !== excludeId && overlapsDraft(item, draft))
    : [];
  const conflictIds = new Set(conflicts.map((item) => item.id));

  function shiftWeek(delta: number) {
    if (!monday) return;
    const nextMonday = addCalendarDays(monday, delta * 7);
    const next = nextMonday ? isoWeekOfBerlinDate(nextMonday) : null;
    if (next) setWeek(next);
  }

  function goToday() {
    const next = isoWeekOfBerlinDate(today);
    if (next) setWeek(next);
    setDayIndex(dayIndexInWeek(next ?? week, today));
  }

  const visibleDays = view === 'day' ? days.filter((_, index) => index === dayIndex) : days;

  return (
    <section className="week-calendar" aria-label="Wochenkalender">
      <div className="week-toolbar">
        <button type="button" className="button ghost" onClick={() => shiftWeek(-1)}>
          Vorherige KW
        </button>
        <label className="field">
          Kalenderwoche
          <input
            type="week"
            aria-label="Kalenderwoche"
            value={weekInputValue(week)}
            onChange={(event) => {
              const parsed = parseWeekInput(event.target.value);
              if (parsed) setWeek(parsed);
            }}
          />
        </label>
        <button type="button" className="button ghost" onClick={() => shiftWeek(1)}>
          Nächste KW
        </button>
        <button type="button" className="button ghost" onClick={goToday}>
          Heute
        </button>
        <p className="muted week-caption">
          KW {week.week}
          {monday && sunday ? ` · ${formatDay(monday)}–${formatDay(sunday)}` : ''}
        </p>
      </div>
      {error ? <p className="banner error">{error}</p> : null}
      {conflicts.length > 0 ? (
        <p className="banner error" role="status">
          Der Zeitraum überschneidet sich mit{' '}
          {conflicts.length === 1 ? 'einem Termin' : `${conflicts.length} Terminen`}. Speichern
          bleibt nach Bestätigung möglich.
        </p>
      ) : null}
      {loading ? <p className="muted">Kalender wird geladen …</p> : null}
      <div className="week-days" role="tablist" aria-label="Wochentag">
        {days.map((date, index) => (
          <button
            key={date}
            type="button"
            role="tab"
            aria-selected={index === dayIndex}
            className={index === dayIndex ? 'week-day-tab on' : 'week-day-tab'}
            onClick={() => setDayIndex(index)}
          >
            {WEEKDAYS[index]} {formatShort(date)}
          </button>
        ))}
      </div>
      <div className="week-scroll">
        <div
          className={view === 'day' ? 'week-grid day' : 'week-grid'}
          style={{ ['--week-hours' as string]: String(hours.end - hours.start) }}
        >
          <div className="week-gutter">
            <div className="week-head" />
            {hourLabels(hours).map((label) => (
              <div key={label} className="week-hour">
                {label}
              </div>
            ))}
          </div>
          {visibleDays.map((date) => {
            const index = days.indexOf(date);
            return (
              <DayColumn
                key={date}
                date={date}
                weekday={WEEKDAYS[index] ?? ''}
                hours={hours}
                items={items.filter((item) => item.id !== excludeId && occupiesDay(item, date))}
                draft={draft && occupiesRange(draft, date) ? draft : null}
                conflictIds={conflictIds}
                draftLabel={draftLabel}
                active={index === dayIndex}
                onPick={onPick}
                onOpen={onOpen}
              />
            );
          })}
        </div>
      </div>
    </section>
  );
}

function DayColumn({
  date,
  weekday,
  hours,
  items,
  draft,
  conflictIds,
  draftLabel,
  active,
  onPick,
  onOpen,
}: {
  date: string;
  weekday: string;
  hours: { start: number; end: number };
  items: AppointmentCalendarItem[];
  draft: { startsAt: Date; endsAt: Date } | null;
  conflictIds: Set<number>;
  draftLabel: string;
  active: boolean;
  onPick: (localStart: string) => void;
  onOpen?: (id: number) => void;
}) {
  const slots = slotStarts(hours);
  const height = (hours.end - hours.start) * 60 * PX_PER_MINUTE;
  const placed = layoutColumns([
    ...items.map((item) => ({
      key: `item-${item.id}`,
      start: new Date(item.startsAt).getTime(),
      end: new Date(item.endsAt).getTime(),
    })),
    ...(draft
      ? [{ key: 'draft', start: draft.startsAt.getTime(), end: draft.endsAt.getTime() }]
      : []),
  ]);
  return (
    <div className={active ? 'week-col active' : 'week-col'}>
      <div className="week-head">
        {weekday} {formatShort(date)}
      </div>
      <div className="week-body" style={{ height }}>
        {slots.map((minute) => {
          const local = localStamp(date, minute);
          return (
            <button
              key={local}
              type="button"
              className="week-slot"
              style={{ height: SLOT_MINUTES * PX_PER_MINUTE }}
              aria-label={`Beginn ${formatShort(date)} ${formatMinute(minute)}`}
              onClick={() => onPick(local)}
            />
          );
        })}
        {items.map((item) => (
          <EventBlock
            key={item.id}
            item={item}
            date={date}
            hours={hours}
            conflict={conflictIds.has(item.id)}
            place={placed.get(`item-${item.id}`)}
            onOpen={onOpen}
          />
        ))}
        {draft ? (
          <DraftBlock
            draft={draft}
            date={date}
            hours={hours}
            conflict={conflictIds.size > 0}
            label={draftLabel}
            place={placed.get('draft')}
          />
        ) : null}
      </div>
    </div>
  );
}

function EventBlock({
  item,
  date,
  hours,
  conflict,
  place,
  onOpen,
}: {
  item: AppointmentCalendarItem;
  date: string;
  hours: { start: number; end: number };
  conflict: boolean;
  place?: { col: number; cols: number };
  onOpen?: (id: number) => void;
}) {
  const box = blockBox(new Date(item.startsAt), new Date(item.endsAt), date, hours);
  if (!box) return null;
  const className =
    item.status === 'cancelled'
      ? 'week-event cancelled'
      : conflict
        ? 'week-event conflict'
        : 'week-event';
  const body = (
    <>
      <strong>{item.title}</strong>
      <span>{item.patientName}</span>
    </>
  );
  if (onOpen) {
    return (
      <button
        type="button"
        className={`${className} open`}
        style={{ top: box.top, height: box.height, ...columnStyle(place) }}
        title={`${item.patientName}: ${item.title}`}
        onClick={() => onOpen(item.id)}
      >
        {body}
      </button>
    );
  }
  return (
    <div
      className={className}
      style={{ top: box.top, height: box.height, ...columnStyle(place) }}
      title={`${item.patientName}: ${item.title}`}
    >
      {body}
    </div>
  );
}

function DraftBlock({
  draft,
  date,
  hours,
  conflict,
  label,
  place,
}: {
  draft: { startsAt: Date; endsAt: Date };
  date: string;
  hours: { start: number; end: number };
  conflict: boolean;
  label: string;
  place?: { col: number; cols: number };
}) {
  const box = blockBox(draft.startsAt, draft.endsAt, date, hours);
  if (!box) return null;
  return (
    <div
      className={conflict ? 'week-draft conflict' : 'week-draft'}
      style={{ top: box.top, height: box.height, ...columnStyle(place) }}
      title={label}
    >
      {label}
    </div>
  );
}

function columnStyle(place?: { col: number; cols: number }): { left: string; right: string } {
  const cols = place?.cols ?? 1;
  const col = place?.col ?? 0;
  const width = 100 / cols;
  return {
    left: `calc(${col * width}% + 0.15rem)`,
    right: `calc(${(cols - col - 1) * width}% + 0.15rem)`,
  };
}

function layoutColumns(
  blocks: { key: string; start: number; end: number }[],
): Map<string, { col: number; cols: number }> {
  const sorted = [...blocks].sort((a, b) => a.start - b.start || a.end - b.end);
  const placed = new Map<string, { col: number; cols: number }>();
  let cluster: { key: string; start: number; end: number }[] = [];
  let clusterEnd = Number.NEGATIVE_INFINITY;

  const flush = () => {
    if (cluster.length === 0) return;
    const colEnds: number[] = [];
    const assigned: { key: string; col: number }[] = [];
    for (const block of cluster) {
      let col = colEnds.findIndex((end) => end <= block.start);
      if (col === -1) {
        col = colEnds.length;
        colEnds.push(block.end);
      } else {
        colEnds[col] = block.end;
      }
      assigned.push({ key: block.key, col });
    }
    for (const item of assigned) placed.set(item.key, { col: item.col, cols: colEnds.length });
    cluster = [];
  };

  for (const block of sorted) {
    if (cluster.length > 0 && block.start >= clusterEnd) flush();
    cluster.push(block);
    clusterEnd = Math.max(clusterEnd, block.end);
  }
  flush();
  return placed;
}

function weekFromStart(startsAt: string, today: string): IsoWeek {
  const date = startsAt.slice(0, 10);
  return isoWeekOfBerlinDate(date) ?? isoWeekOfBerlinDate(today) ?? { year: 2026, week: 1 };
}

function dayIndexInWeek(week: IsoWeek, today: string): number {
  const monday = mondayOfIsoWeek(week.year, week.week);
  if (!monday) return 0;
  for (let index = 0; index < 7; index += 1) {
    if (addCalendarDays(monday, index) === today) return index;
  }
  return 0;
}

function draftRange(startsAt: string, endsAt: string): { startsAt: Date; endsAt: Date } | null {
  if (!startsAt || !endsAt) return null;
  const start = parseLocal(startsAt);
  const end = parseLocal(endsAt);
  if (!start || !end || end.getTime() <= start.getTime()) return null;
  return { startsAt: start, endsAt: end };
}

function parseLocal(value: string): Date | null {
  return parseAppointmentInstant(value);
}

function overlapsDraft(
  item: AppointmentCalendarItem,
  draft: { startsAt: Date; endsAt: Date },
): boolean {
  if (item.status === 'cancelled') return false;
  return rangesOverlap(
    draft.startsAt,
    draft.endsAt,
    new Date(item.startsAt),
    new Date(item.endsAt),
  );
}

function occupiesDay(item: AppointmentCalendarItem, date: string): boolean {
  return occupiesRange({ startsAt: new Date(item.startsAt), endsAt: new Date(item.endsAt) }, date);
}

function occupiesRange(range: { startsAt: Date; endsAt: Date }, date: string): boolean {
  const dayStart = berlinMidnight(date);
  const next = addCalendarDays(date, 1);
  const dayEnd = next ? berlinMidnight(next) : null;
  if (!dayStart || !dayEnd) return false;
  return rangesOverlap(range.startsAt, range.endsAt, dayStart, dayEnd);
}

function visibleHours(
  items: AppointmentCalendarItem[],
  draft: { startsAt: Date; endsAt: Date } | null,
): { start: number; end: number } {
  let start = DEFAULT_START_HOUR;
  let end = DEFAULT_END_HOUR;
  const consider = (instant: Date) => {
    const parts = berlinClock(instant);
    if (!parts) return;
    start = Math.min(start, parts.hour);
    end = Math.max(end, parts.minute > 0 || parts.hour === 0 ? parts.hour + 1 : parts.hour);
  };
  for (const item of items) {
    consider(new Date(item.startsAt));
    consider(new Date(new Date(item.endsAt).getTime() - 60_000));
  }
  if (draft) {
    consider(draft.startsAt);
    consider(new Date(draft.endsAt.getTime() - 60_000));
  }
  start = Math.max(0, start);
  end = Math.min(24, Math.max(end, start + 1));
  return { start, end };
}

function hourLabels(hours: { start: number; end: number }): string[] {
  return Array.from(
    { length: hours.end - hours.start },
    (_, index) => `${String(hours.start + index).padStart(2, '0')}:00`,
  );
}

function slotStarts(hours: { start: number; end: number }): number[] {
  const slots: number[] = [];
  for (let minute = hours.start * 60; minute < hours.end * 60; minute += SLOT_MINUTES) {
    slots.push(minute);
  }
  return slots;
}

function blockBox(
  startsAt: Date,
  endsAt: Date,
  date: string,
  hours: { start: number; end: number },
): { top: number; height: number } | null {
  const dayStart = berlinMidnight(date);
  const next = addCalendarDays(date, 1);
  const dayEnd = next ? berlinMidnight(next) : null;
  if (!dayStart || !dayEnd) return null;
  const start = Math.max(startsAt.getTime(), dayStart.getTime());
  const end = Math.min(endsAt.getTime(), dayEnd.getTime());
  if (end <= start) return null;
  const startMin = minutesFromMidnight(new Date(start));
  const endMin = minutesFromMidnight(
    new Date(end === dayEnd.getTime() ? new Date(end - 60_000) : new Date(end)),
  );
  const topMin = Math.max(startMin, hours.start * 60);
  const bottomMin = Math.min(Math.max(endMin, startMin + 15), hours.end * 60);
  if (bottomMin <= topMin) return null;
  return {
    top: (topMin - hours.start * 60) * PX_PER_MINUTE,
    height: Math.max((bottomMin - topMin) * PX_PER_MINUTE, 32),
  };
}

function minutesFromMidnight(date: Date): number {
  const parts = berlinClock(date);
  if (!parts) return 0;
  return parts.hour * 60 + parts.minute;
}

function berlinMidnight(isoDate: string): Date | null {
  const parts = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  if (!parts) return null;
  return parseBerlin(Number(parts[1]), Number(parts[2]), Number(parts[3]), 0, 0);
}

function parseBerlin(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
): Date | null {
  for (let offset = 14 * 60; offset >= -14 * 60; offset -= 15) {
    const utc = new Date(Date.UTC(year, month - 1, day, hour, minute - offset, 0));
    const got = berlinClock(utc);
    if (
      got &&
      got.year === year &&
      got.month === month &&
      got.day === day &&
      got.hour === hour &&
      got.minute === minute
    ) {
      return utc;
    }
  }
  return null;
}

function berlinClock(date: Date): {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
} | null {
  if (Number.isNaN(date.getTime())) return null;
  const formatted = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Berlin',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);
  const bag: Record<string, string> = {};
  for (const part of formatted) bag[part.type] = part.value;
  let hour = Number(bag.hour);
  if (hour === 24) hour = 0;
  return {
    year: Number(bag.year),
    month: Number(bag.month),
    day: Number(bag.day),
    hour,
    minute: Number(bag.minute),
  };
}

function localStamp(date: string, minute: number): string {
  const hour = Math.floor(minute / 60);
  const min = minute % 60;
  return `${date}T${String(hour).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
}

function formatMinute(minute: number): string {
  return `${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`;
}

function formatDay(isoDate: string): string {
  const [year, month, day] = isoDate.split('-');
  return `${day}.${month}.${year}`;
}

function formatShort(isoDate: string): string {
  const [, month, day] = isoDate.split('-');
  return `${day}.${month}.`;
}
