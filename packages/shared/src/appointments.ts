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

/** Termineinstellungen. Beide Werte speichern sofort. */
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

export interface AppointmentReminderRunView {
  sent: number;
  skipped: number;
  failed: number;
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
