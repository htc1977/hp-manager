export const APPOINTMENT_PAGE_SIZE = 30;
export const APPOINTMENT_TITLE_MAX = 200;
export const APPOINTMENT_LOCATION_MAX = 200;
export const APPOINTMENT_NOTES_MAX = 4_000;

export const APPOINTMENT_STATUSES = [
  { key: 'confirmed', label: 'bestätigt' },
  { key: 'externally_changed', label: 'extern geändert' },
  { key: 'externally_deleted', label: 'extern gelöscht' },
  { key: 'cancelled', label: 'abgesagt' },
] as const;

export const APPOINTMENT_CANCEL_BY = [
  { key: 'patient', label: 'durch Patient' },
  { key: 'practice', label: 'durch Praxis' },
] as const;

export type AppointmentCancelBy = (typeof APPOINTMENT_CANCEL_BY)[number]['key'];

export function appointmentCancelByLabel(key: string): string {
  return APPOINTMENT_CANCEL_BY.find((item) => item.key === key)?.label ?? key;
}

export type AppointmentStatus = (typeof APPOINTMENT_STATUSES)[number]['key'];

export function appointmentStatusLabel(key: string): string {
  return APPOINTMENT_STATUSES.find((item) => item.key === key)?.label ?? key;
}

export const APPOINTMENT_TASK_KINDS = [
  { key: 'moved', label: 'verschoben' },
  { key: 'deleted', label: 'gelöscht' },
] as const;

export type AppointmentTaskKind = (typeof APPOINTMENT_TASK_KINDS)[number]['key'];

export function appointmentTaskKindLabel(key: string): string {
  return APPOINTMENT_TASK_KINDS.find((item) => item.key === key)?.label ?? key;
}

export const APPOINTMENT_DECISIONS = [
  'accept',
  'reject',
  'adjust',
  'reactivate',
  'acknowledge',
] as const;

export type AppointmentDecision = (typeof APPOINTMENT_DECISIONS)[number];

/** Termineinstellungen. Jeder Abschnitt speichert mit „Speichern“. */
export interface AppointmentSettings {
  defaultDurationMinutes: number;
  reminderDays: number;
  calendarHours: CalendarDayHours[];
}

export interface CalendarDayHours {
  weekday: number;
  closed: boolean;
  start: string;
  end: string;
}

export const DEFAULT_CALENDAR_HOURS: CalendarDayHours[] = [1, 2, 3, 4, 5, 6, 7].map((weekday) => ({
  weekday,
  closed: false,
  start: '07:00',
  end: '20:00',
}));

export function calendarHoursError(days: CalendarDayHours[]): string | null {
  if (!Array.isArray(days) || days.length !== 7) return 'Die Kalenderzeiten brauchen sieben Tage.';
  for (const day of days) {
    if (day.weekday < 1 || day.weekday > 7) return 'Der Wochentag ist ungültig.';
    if (day.closed) continue;
    if (!/^\d{2}:\d{2}$/.test(day.start) || !/^\d{2}:\d{2}$/.test(day.end)) {
      return 'Die Kalenderzeit ist ungültig.';
    }
    if (day.end <= day.start) return 'Das Ende muss nach dem Beginn liegen.';
  }
  return null;
}

export const CLOCK_FORMAT_ERROR = 'Bitte eine Uhrzeit als HH:MM eintragen, zum Beispiel 08:30.';

/** Liest eine Uhrzeit als `HH:MM` oder `HHMM`. */
export function parseClock(value: string): string | null {
  const compact = value.trim().replace(/\s+/g, '');
  const colon = /^(\d{1,2}):(\d{2})$/.exec(compact);
  const digits = /^(\d{3,4})$/.exec(compact);
  let hour: number;
  let minute: number;
  if (colon) {
    hour = Number(colon[1]);
    minute = Number(colon[2]);
  } else if (digits) {
    const raw = digits[1] ?? '';
    hour = Number(raw.length === 3 ? raw.slice(0, 1) : raw.slice(0, 2));
    minute = Number(raw.slice(-2));
  } else {
    return null;
  }
  if (!Number.isInteger(hour) || !Number.isInteger(minute)) return null;
  if (hour < 0 || hour > 23 || minute < 0 || minute > 59) return null;
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

/** Fehler eines Wochentags im Entwurf der Kalenderzeiten, je Feld. */
export function calendarDayDraftErrors(day: CalendarDayHours): {
  start: string | null;
  end: string | null;
} {
  if (day.closed) return { start: null, end: null };
  const start = parseClock(day.start);
  const end = parseClock(day.end);
  if (!start || !end) {
    return { start: start ? null : CLOCK_FORMAT_ERROR, end: end ? null : CLOCK_FORMAT_ERROR };
  }
  return { start: null, end: end <= start ? 'Das Ende muss nach dem Beginn liegen.' : null };
}

/** Übernimmt nur den Abschnitt Kalenderzeiten. `null`, solange ein Feld ungültig ist. */
export function withCalendarHoursDraft(
  stored: AppointmentSettings,
  draft: CalendarDayHours[],
): AppointmentSettings | null {
  const calendarHours: CalendarDayHours[] = [];
  for (const [index, day] of draft.entries()) {
    const errors = calendarDayDraftErrors(day);
    if (errors.start || errors.end) return null;
    const previous = stored.calendarHours[index] ?? day;
    calendarHours.push({
      ...day,
      start: parseClock(day.start) ?? previous.start,
      end: parseClock(day.end) ?? previous.end,
    });
  }
  return calendarHoursError(calendarHours) ? null : { ...stored, calendarHours };
}

export function calendarHoursChanged(
  stored: CalendarDayHours[],
  draft: CalendarDayHours[],
): boolean {
  return draft.some((day, index) => {
    const before = stored[index];
    return (
      !before ||
      day.closed !== before.closed ||
      (parseClock(day.start) ?? day.start) !== before.start ||
      (parseClock(day.end) ?? day.end) !== before.end
    );
  });
}

export interface AppointmentReminderRunView {
  sent: number;
  skipped: number;
  failed: number;
}

export interface AppointmentReminderPendingView {
  count: number;
}

/** CalDAV aus der Administration. Das Passwort steht hier nicht. */
export const CALDAV_LOOKBACK_DAYS = [0, 7, 14, 30, 90] as const;
export type CaldavLookbackDays = (typeof CALDAV_LOOKBACK_DAYS)[number];

export interface CaldavSettingsView {
  calendarUrl: string;
  username: string;
  passwordSet: boolean;
  lookbackDays: CaldavLookbackDays;
  lastImportAt: string | null;
}

export interface CaldavSettingsWrite {
  calendarUrl: string;
  username: string;
  password: string | null;
  lookbackDays?: CaldavLookbackDays;
}

export interface CaldavTestResult {
  ok: true;
  displayName: string;
}

export const CALDAV_SYNC_JOB = 'caldav_sync';
export const CALDAV_SYNC_LABEL = 'CalDAV-Abgleich';
export const CALDAV_SYNC_SCHEDULE_LABEL = 'alle 15 Minuten';

export type SyncTrigger = 'manual' | 'schedule';
export type SyncRunStatus = 'running' | 'succeeded' | 'succeeded_with_warnings' | 'failed';

export function syncRunStatusLabel(status: string): string {
  switch (status) {
    case 'succeeded':
      return 'Erfolg';
    case 'succeeded_with_warnings':
      return 'Erfolg mit Warnungen';
    case 'failed':
      return 'Fehler';
    case 'running':
      return 'läuft';
    default:
      return status;
  }
}

export interface SyncRunView {
  id: number;
  job: string;
  trigger: SyncTrigger;
  status: SyncRunStatus;
  startedAt: string;
  finishedAt: string | null;
  createdCount: number;
  updatedCount: number;
  externalCount: number;
  protocol: string | null;
}

export interface CaldavJobView {
  job: typeof CALDAV_SYNC_JOB;
  label: string;
  scheduleLabel: string;
  enabled: boolean;
  running: boolean;
  lastRun: SyncRunView | null;
}

export interface CaldavJobOverview {
  job: CaldavJobView;
  runs: SyncRunView[];
}

/** Termin, wie Formular und Detail ihn sprechen. Zeitpunkte sind ISO-UTC. */
export interface AppointmentRecord {
  id: number;
  patientId: number;
  patientName: string;
  title: string;
  startsAt: string;
  endsAt: string;
  location: string;
  notes: string;
  status: AppointmentStatus;
  uid: string;
  proposedStartsAt: string | null;
  proposedEndsAt: string | null;
  cancelledBy: AppointmentCancelBy | null;
  cancelReason: string;
  pendingSync: boolean;
  syncWarning: string | null;
}

export interface AppointmentWrite {
  patientId: number;
  title: string;
  startsAt: string;
  endsAt: string;
  location: string;
  notes: string;
}

export interface AppointmentListItem {
  id: number;
  patientId: number;
  patientName: string;
  title: string;
  startsAt: string;
  endsAt: string;
  status: AppointmentStatus;
  openTask: boolean;
}

export interface AppointmentListResponse {
  items: AppointmentListItem[];
  total: number;
  page: number;
  pageSize: number;
}

/** Belegender Termin der Wochenansicht. Zeitpunkte sind ISO-UTC. */
export interface AppointmentCalendarItem {
  id: number;
  patientId: number;
  patientName: string;
  title: string;
  startsAt: string;
  endsAt: string;
  status: AppointmentStatus;
  proposedStartsAt: string | null;
  proposedEndsAt: string | null;
}

export interface ExternalCalendarItem {
  id: number;
  title: string;
  startsAt: string;
  endsAt: string;
  allDay: boolean;
}

export interface AppointmentCalendarResponse {
  items: AppointmentCalendarItem[];
  external: ExternalCalendarItem[];
}

export interface AppointmentTaskItem {
  id: number;
  appointmentId: number;
  patientId: number;
  patientName: string;
  title: string;
  kind: AppointmentTaskKind;
  status: 'open' | 'done';
  message: string;
  startsAt: string;
  endsAt: string;
  proposedStartsAt: string | null;
  proposedEndsAt: string | null;
  createdAt: string;
}

/** Nur die Anzahl offener Kalenderkonflikte, ohne Patientendaten. */
export interface AppointmentTaskCount {
  count: number;
}

export interface AppointmentTaskListResponse {
  items: AppointmentTaskItem[];
  total: number;
  page: number;
  pageSize: number;
}

export interface AppointmentAuditChange {
  id: number;
  actor: string;
  at: string;
  before: Record<string, string | null> | null;
  after: Record<string, string | null> | null;
}

export interface AppointmentDetail extends AppointmentRecord {
  openTask: AppointmentTaskItem | null;
  audit: AppointmentAuditChange[];
  caldavConfigured: boolean;
  lastCaldavSyncAt: string | null;
}
