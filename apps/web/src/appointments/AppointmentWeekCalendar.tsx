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
  DEFAULT_CALENDAR_HOURS,
  type AppointmentCalendarItem,
  type AppointmentCalendarResponse,
  type AppointmentSettings,
  type CalendarDayHours,
  type ExternalCalendarItem,
  type IsoWeek,
} from '@hp/shared';
import { ApiError, api } from '../api';
import { isCompleteDate } from '../date-filter';
import { calendarCaption } from './format';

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
  const [external, setExternal] = useState<ExternalCalendarItem[]>([]);
  const [calendarHours, setCalendarHours] = useState<CalendarDayHours[]>(DEFAULT_CALENDAR_HOURS);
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
    Promise.all([
      api<AppointmentCalendarResponse>(`/api/appointments/calendar?from=${monday}&to=${sunday}`, {
        signal: controller.signal,
      }),
      api<AppointmentSettings>('/api/appointment-settings', { signal: controller.signal }),
    ])
      .then(([result, settings]) => {
        setItems(result.items);
        setExternal(result.external ?? []);
        setCalendarHours(settings.calendarHours ?? DEFAULT_CALENDAR_HOURS);
        onItems?.(result.items);
      })
      .catch((caught: unknown) => {
        if (caught instanceof DOMException && caught.name === 'AbortError') return;
        setItems([]);
        setExternal([]);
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
  const hours = visibleHours(items, external, draft, calendarHours, view, days[dayIndex] ?? null);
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

  function goToDay(date: string | null) {
    const next = date ? isoWeekOfBerlinDate(date) : null;
    if (!date || !next) return;
    setWeek(next);
    setDayIndex(weekdayOf(date) - 1);
  }

  function shift(delta: number) {
    const day = days[dayIndex];
    if (view === 'day' && day) goToDay(addCalendarDays(day, delta));
    else shiftWeek(delta);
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
        <button type="button" className="button ghost" onClick={() => shift(-1)}>
          {view === 'day' ? 'Vorheriger Tag' : 'Vorherige Woche'}
        </button>
        <button type="button" className="button ghost" onClick={goToday}>
          Heute
        </button>
        {view === 'day' ? (
          <label className="field">
            Datum
            <input
              type="date"
              aria-label="Datum"
              value={days[dayIndex] ?? ''}
              onChange={(event) => {
                const { value } = event.target;
                if (value && isCompleteDate(value)) goToDay(value);
              }}
            />
          </label>
        ) : (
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
        )}
        <button type="button" className="button ghost" onClick={() => shift(1)}>
          {view === 'day' ? 'Nächster Tag' : 'Nächste Woche'}
        </button>
        <p
          className={view === 'day' ? 'week-caption is-day' : 'muted week-caption'}
          aria-live="polite"
        >
          {calendarCaption(view, week.week, monday, sunday, days[dayIndex] ?? null)}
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
      <p className="week-legend">
        <span className="practice">Praxistermin</span>
        <span className="external">Externer Kalender</span>
      </p>
      {view === 'day' && closedDay(calendarHours, days[dayIndex] ?? '') ? (
        <p className="banner note">Dieser Tag ist geschlossen.</p>
      ) : null}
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
                items={items.filter((item) => item.id !== excludeId && occupiesVisible(item, date))}
                external={external.filter((item) =>
                  occupiesRange(
                    { startsAt: new Date(item.startsAt), endsAt: new Date(item.endsAt) },
                    date,
                  ),
                )}
                hoursOfDay={hoursOfDay(calendarHours, date)}
                closed={closedDay(calendarHours, date)}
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
  external,
  hoursOfDay,
  closed,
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
  external: ExternalCalendarItem[];
  hoursOfDay: { start: number; end: number };
  closed: boolean;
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
    ...items.flatMap((item) =>
      item.proposedStartsAt && item.proposedEndsAt
        ? [
            {
              key: `prop-${item.id}`,
              start: new Date(item.proposedStartsAt).getTime(),
              end: new Date(item.proposedEndsAt).getTime(),
            },
          ]
        : [],
    ),
    ...external.map((item) => ({
      key: `ext-${item.id}`,
      start: new Date(item.startsAt).getTime(),
      end: new Date(item.endsAt).getTime(),
    })),
    ...(draft
      ? [{ key: 'draft', start: draft.startsAt.getTime(), end: draft.endsAt.getTime() }]
      : []),
  ]);
  return (
    <div className={`${active ? 'week-col active' : 'week-col'}${closed ? ' closed' : ''}`}>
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
              className={`${slotMuted(minute, hoursOfDay, closed) ? 'week-slot muted' : 'week-slot'}${minute % 60 === 0 ? ' half' : ''}`}
              style={{ height: SLOT_MINUTES * PX_PER_MINUTE }}
              aria-label={`Beginn ${formatShort(date)} ${formatMinute(minute)}`}
              onClick={() => onPick(local)}
            />
          );
        })}
        {external.map((item) => (
          <ExternalBlock
            key={`ext-${item.id}`}
            item={item}
            date={date}
            hours={hours}
            place={placed.get(`ext-${item.id}`)}
          />
        ))}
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
        {items.map((item) =>
          item.status === 'externally_changed' && item.proposedStartsAt && item.proposedEndsAt ? (
            <ProposedBlock
              key={`prop-${item.id}`}
              item={item}
              date={date}
              hours={hours}
              place={placed.get(`prop-${item.id}`)}
            />
          ) : null,
        )}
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
  const className = [
    'week-event',
    item.status === 'cancelled' ? 'cancelled' : '',
    item.status === 'externally_changed' ? 'changed' : '',
    conflict ? 'conflict' : '',
    box.compact ? 'compact' : '',
  ]
    .filter(Boolean)
    .join(' ');
  const time = formatRange(item.startsAt, item.endsAt);
  const label = `${item.patientName}: ${item.title}, ${time}${
    item.status === 'externally_changed' ? ', extern geändert' : ''
  }${item.status === 'cancelled' ? ', abgesagt' : ''}
  }${box.hint ? `, ${box.hint}` : ''}`;
  const body = box.compact ? (
    <CompactLabel
      time={time}
      name={item.patientName}
      hint={box.hint}
      suffix={item.status === 'externally_changed' ? ' · extern geändert' : ''}
      twoLines={box.height >= 30}
    />
  ) : (
    <>
      {box.hint ? <em>{box.hint}</em> : null}
      <strong>{item.title}</strong>
      <span>{item.patientName}</span>
      {item.status === 'externally_changed' ? <span>extern geändert</span> : null}
      {item.status === 'cancelled' && box.height >= 66 && !box.hint ? <span>abgesagt</span> : null}
    </>
  );
  if (onOpen) {
    return (
      <button
        type="button"
        className={`${className} open`}
        style={{ top: box.top, height: box.height, ...columnStyle(place) }}
        title={label}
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
      title={label}
    >
      {body}
    </div>
  );
}

/** Bei wenig Platz steht der Name vorn und nur der Beginn klein darunter. */
function CompactLabel({
  time,
  name,
  hint,
  suffix = '',
  twoLines,
}: {
  time: string;
  name: string;
  hint: string | null;
  suffix?: string;
  twoLines: boolean;
}) {
  return (
    <>
      <span className="week-label-wide">
        {hint ? `${hint} · ` : ''}
        {time} {name}
        {suffix}
      </span>
      <span className={twoLines ? 'week-label-narrow stacked' : 'week-label-narrow'}>
        <span>{name}</span>
        <span className="week-label-time">
          {hint ?? time.split('–')[0]}
          {suffix}
        </span>
      </span>
    </>
  );
}

function ProposedBlock({
  item,
  date,
  hours,
  place,
}: {
  item: AppointmentCalendarItem;
  date: string;
  hours: { start: number; end: number };
  place?: { col: number; cols: number };
}) {
  if (!item.proposedStartsAt || !item.proposedEndsAt) return null;
  const box = blockBox(new Date(item.proposedStartsAt), new Date(item.proposedEndsAt), date, hours);
  if (!box) return null;
  const time = formatRange(item.proposedStartsAt, item.proposedEndsAt);
  return (
    <div
      className="week-event proposed"
      style={{ top: box.top, height: box.height, ...columnStyle(place) }}
      title={`${item.patientName}: vorgeschlagene Zeit ${time}`}
    >
      <span>
        Vorschlag {time} {item.patientName}
      </span>
    </div>
  );
}

function ExternalBlock({
  item,
  date,
  hours,
  place,
}: {
  item: ExternalCalendarItem;
  date: string;
  hours: { start: number; end: number };
  place?: { col: number; cols: number };
}) {
  const box = blockBox(new Date(item.startsAt), new Date(item.endsAt), date, hours);
  if (!box) return null;
  const time = formatRange(item.startsAt, item.endsAt);
  return (
    <div
      className={`week-event external${box.compact ? ' compact' : ''}`}
      style={{ top: box.top, height: box.height, ...columnStyle(place) }}
      title={`${item.title}, ${time}, Externer Kalender (nur lesend)${box.hint ? `, ${box.hint}` : ''}`}
      onClick={(event) => {
        event.preventDefault();
        event.stopPropagation();
      }}
      onMouseDown={(event) => {
        event.preventDefault();
        event.stopPropagation();
      }}
    >
      {box.compact ? (
        <CompactLabel time={time} name={item.title} hint={box.hint} twoLines={box.height >= 30} />
      ) : (
        <>
          {box.hint ? <em>{box.hint}</em> : null}
          <strong>{item.title}</strong>
          <span>Externer Kalender</span>
        </>
      )}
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
  if (rangesOverlap(draft.startsAt, draft.endsAt, new Date(item.startsAt), new Date(item.endsAt))) {
    return true;
  }
  if (item.proposedStartsAt && item.proposedEndsAt) {
    return rangesOverlap(
      draft.startsAt,
      draft.endsAt,
      new Date(item.proposedStartsAt),
      new Date(item.proposedEndsAt),
    );
  }
  return false;
}

function occupiesVisible(item: AppointmentCalendarItem, date: string): boolean {
  if (occupiesRange({ startsAt: new Date(item.startsAt), endsAt: new Date(item.endsAt) }, date)) {
    return true;
  }
  if (!item.proposedStartsAt || !item.proposedEndsAt) return false;
  return occupiesRange(
    { startsAt: new Date(item.proposedStartsAt), endsAt: new Date(item.proposedEndsAt) },
    date,
  );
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
  external: ExternalCalendarItem[],
  draft: { startsAt: Date; endsAt: Date } | null,
  calendarHours: CalendarDayHours[],
  view: 'week' | 'day',
  day: string | null,
): { start: number; end: number } {
  const days =
    view === 'day' && day
      ? [hoursOfDay(calendarHours, day)]
      : calendarHours.map((item) => hoursOf(item));
  let start = Math.min(...days.map((item) => item.start), DEFAULT_START_HOUR);
  let end = Math.max(...days.map((item) => item.end), DEFAULT_END_HOUR);
  if (view === 'day' && day) {
    const own = hoursOfDay(calendarHours, day);
    start = own.start;
    end = own.end;
  } else {
    start = Math.min(
      ...calendarHours.filter((item) => !item.closed).map((item) => hourOf(item.start)),
      DEFAULT_START_HOUR,
    );
    end = Math.max(
      ...calendarHours.filter((item) => !item.closed).map((item) => hourOf(item.end, true)),
      DEFAULT_END_HOUR,
    );
  }
  const consider = (instant: Date) => {
    const parts = berlinClock(instant);
    if (!parts) return;
    start = Math.min(start, parts.hour);
    end = Math.max(end, parts.minute > 0 || parts.hour === 0 ? parts.hour + 1 : parts.hour);
  };
  for (const item of items) {
    consider(new Date(item.startsAt));
    consider(new Date(new Date(item.endsAt).getTime() - 60_000));
    if (item.proposedStartsAt && item.proposedEndsAt) {
      consider(new Date(item.proposedStartsAt));
      consider(new Date(new Date(item.proposedEndsAt).getTime() - 60_000));
    }
  }
  for (const item of external) {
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

function hoursOf(day: CalendarDayHours): { start: number; end: number } {
  if (day.closed) return { start: DEFAULT_START_HOUR, end: DEFAULT_END_HOUR };
  return { start: hourOf(day.start), end: hourOf(day.end, true) };
}

function hoursOfDay(days: CalendarDayHours[], date: string): { start: number; end: number } {
  const weekday = weekdayOf(date);
  const found = days.find((item) => item.weekday === weekday);
  return found ? hoursOf(found) : { start: DEFAULT_START_HOUR, end: DEFAULT_END_HOUR };
}

function closedDay(days: CalendarDayHours[], date: string): boolean {
  const weekday = weekdayOf(date);
  return days.find((item) => item.weekday === weekday)?.closed ?? false;
}

function weekdayOf(date: string): number {
  const [year, month, day] = date.split('-').map(Number);
  const utc = new Date(Date.UTC(year ?? 1970, (month ?? 1) - 1, day ?? 1));
  const js = utc.getUTCDay();
  return js === 0 ? 7 : js;
}

function hourOf(value: string, end = false): number {
  const [hour, minute] = value.split(':').map(Number);
  const whole = hour ?? 0;
  if (end && (minute ?? 0) > 0) return whole + 1;
  return whole;
}

function slotMuted(
  minute: number,
  hoursOfDay: { start: number; end: number },
  closed: boolean,
): boolean {
  if (closed) return true;
  const hour = Math.floor(minute / 60);
  return hour < hoursOfDay.start || hour >= hoursOfDay.end;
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
): { top: number; height: number; compact: boolean; hint: string | null } | null {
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
  const visibleStart = hours.start * 60;
  const visibleEnd = hours.end * 60;
  const clippedStart = startMin < visibleStart;
  const clippedEnd = endMin > visibleEnd;
  const topMin = Math.max(startMin, visibleStart);
  const bottomMin = Math.min(Math.max(endMin, startMin + 15), visibleEnd);
  if (bottomMin <= topMin && !clippedStart && !clippedEnd) return null;
  const top =
    clippedStart && bottomMin <= topMin
      ? 0
      : (Math.max(topMin, visibleStart) - visibleStart) * PX_PER_MINUTE;
  const rawHeight =
    bottomMin <= topMin
      ? 22
      : Math.max((bottomMin - Math.max(topMin, visibleStart)) * PX_PER_MINUTE, 22);
  const hints: string[] = [];
  if (clippedStart) hints.push(`ab ${formatMinute(startMin)}`);
  if (clippedEnd) hints.push(`bis ${formatMinute(endMin)}`);
  return {
    top,
    height: rawHeight,
    compact: rawHeight < 40,
    hint: hints.length > 0 ? hints.join(', ') : null,
  };
}

function formatRange(startsAt: string, endsAt: string): string {
  const start = berlinClock(new Date(startsAt));
  const end = berlinClock(new Date(endsAt));
  if (!start || !end) return '';
  return `${formatMinute(start.hour * 60 + start.minute)}–${formatMinute(end.hour * 60 + end.minute)}`;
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

function formatShort(isoDate: string): string {
  const [, month, day] = isoDate.split('-');
  return `${day}.${month}.`;
}
