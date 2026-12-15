import {
  APPOINTMENT_LOCATION_MAX,
  APPOINTMENT_NOTES_MAX,
  APPOINTMENT_STATUSES,
  APPOINTMENT_TITLE_MAX,
  parseAppointmentInstant,
  type AppointmentStatus,
} from '@hp/shared';

const MAX_MS = 24 * 60 * 60 * 1000;

export type AppointmentInput = {
  patientId: number;
  title: string;
  startsAt: string;
  endsAt: string;
  location: string;
  notes: string;
};

export type AppointmentDraft = {
  patientId: number;
  title: string;
  startsAt: Date;
  endsAt: Date;
  location: string;
  notes: string;
};

export function appointmentFieldError(input: AppointmentInput): string | null {
  if (!Number.isInteger(input.patientId) || input.patientId < 1) return 'Der Patient fehlt.';
  const title = input.title.trim();
  if (title.length === 0) return 'Der Titel fehlt.';
  if (title.length > APPOINTMENT_TITLE_MAX) return 'Der Titel ist zu lang.';
  const startsAt = parseAppointmentInstant(input.startsAt);
  if (!startsAt) return 'Der Beginn ist ungültig.';
  const endsAt = parseAppointmentInstant(input.endsAt);
  if (!endsAt) return 'Das Ende ist ungültig.';
  if (endsAt.getTime() <= startsAt.getTime()) return 'Das Ende liegt nicht nach dem Beginn.';
  if (endsAt.getTime() - startsAt.getTime() > MAX_MS)
    return 'Ein Termin dauert höchstens 24 Stunden.';
  if (input.location.trim().length > APPOINTMENT_LOCATION_MAX) return 'Der Ort ist zu lang.';
  if (input.notes.trim().length > APPOINTMENT_NOTES_MAX) return 'Die Notiz ist zu lang.';
  return null;
}

export function appointmentDraft(input: AppointmentInput): AppointmentDraft {
  const startsAt = parseAppointmentInstant(input.startsAt);
  const endsAt = parseAppointmentInstant(input.endsAt);
  if (!startsAt || !endsAt) throw new Error('Zeitpunkt fehlt');
  return {
    patientId: input.patientId,
    title: input.title.trim(),
    startsAt,
    endsAt,
    location: input.location.trim(),
    notes: input.notes.trim(),
  };
}

export function appointmentStatusOrAll(value: string): AppointmentStatus | 'all' | null {
  if (value === 'all') return 'all';
  return APPOINTMENT_STATUSES.some((item) => item.key === value)
    ? (value as AppointmentStatus)
    : null;
}
