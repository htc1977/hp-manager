import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  APPOINTMENT_DEFAULT_DURATION_MINUTES,
  addBerlinMinutes,
  parseAppointmentInstant,
  rangesOverlap,
  type AppointmentCalendarItem,
  type AppointmentSettings,
  type AppointmentWrite,
  type PatientOption,
} from '@hp/shared';
import { ApiError, api } from '../api';
import { useFormGuard } from '../components/unsaved-changes';
import { useConfirm } from '../components/confirm-dialog';
import { AppointmentWeekCalendar } from './AppointmentWeekCalendar';
import { FieldLabel, ValidatedForm } from '../components/validated-form';
import { endError } from '../components/validation';

export function AppointmentForm({
  initial,
  patientName,
  excludeId,
  submitLabel,
  creating = false,
  onSubmit,
  onCancel,
}: {
  initial?: Partial<AppointmentWrite> & { patientName?: string };
  patientName?: string;
  excludeId?: number;
  submitLabel: string;
  creating?: boolean;
  onSubmit: (value: AppointmentWrite) => Promise<void>;
  onCancel?: () => void;
}) {
  const confirm = useConfirm();
  const [options, setOptions] = useState<PatientOption[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [patientId, setPatientId] = useState(initial?.patientId ? String(initial.patientId) : '');
  const [title, setTitle] = useState(initial?.title ?? '');
  const [startsAt, setStartsAt] = useState(initial?.startsAt ?? '');
  const [endsAt, setEndsAt] = useState(initial?.endsAt ?? '');
  const [location, setLocation] = useState(initial?.location ?? '');
  const [notes, setNotes] = useState(initial?.notes ?? '');
  const [weekItems, setWeekItems] = useState<AppointmentCalendarItem[]>([]);
  const [defaultDuration, setDefaultDuration] = useState(APPOINTMENT_DEFAULT_DURATION_MINUTES);
  const loadedDuration = useRef(APPOINTMENT_DEFAULT_DURATION_MINUTES);
  const guard = useFormGuard({ patientId, title, startsAt, endsAt, location, notes }, (saved) => {
    setPatientId(saved.patientId);
    setTitle(saved.title);
    setStartsAt(saved.startsAt);
    setEndsAt(saved.endsAt);
    setLocation(saved.location);
    setNotes(saved.notes);
  });
  const { adoptDefaults } = guard;

  useEffect(() => {
    const controller = new AbortController();
    api<PatientOption[]>('/api/patients/options', { signal: controller.signal })
      .then(setOptions)
      .catch(() => setOptions([]));
    api<AppointmentSettings>('/api/appointment-settings', { signal: controller.signal })
      .then((settings) => setDefaultDuration(settings.defaultDurationMinutes))
      .catch(() => setDefaultDuration(APPOINTMENT_DEFAULT_DURATION_MINUTES));
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (!creating || !startsAt) {
      loadedDuration.current = defaultDuration;
      return;
    }
    const previous = loadedDuration.current;
    loadedDuration.current = defaultDuration;
    const currentStart = parseAppointmentInstant(startsAt);
    const currentEnd = parseAppointmentInstant(endsAt);
    const currentMinutes =
      currentStart && currentEnd && currentEnd.getTime() > currentStart.getTime()
        ? Math.round((currentEnd.getTime() - currentStart.getTime()) / 60_000)
        : null;
    if (endsAt && currentMinutes !== previous) return;
    const nextEnd = addBerlinMinutes(startsAt, defaultDuration);
    if (!nextEnd) return;
    setEndsAt(nextEnd);
    // Das automatisch ergänzte Ende einer Vorgabe ist keine Eingabe.
    if (startsAt === initial?.startsAt && !initial?.endsAt) adoptDefaults({ endsAt: nextEnd });
  }, [creating, defaultDuration, endsAt, startsAt]);

  const selectedId = patientId ? Number(patientId) : initial?.patientId;
  const choices =
    selectedId && !options.some((option) => option.id === selectedId)
      ? [
          {
            id: selectedId,
            name: patientName ?? initial?.patientName ?? 'Patient',
            email: '',
          },
          ...options,
        ]
      : options;

  const conflicts = useMemo(
    () => overlappingItems(weekItems, startsAt, endsAt, excludeId),
    [weekItems, startsAt, endsAt, excludeId],
  );

  function applyStart(localStart: string) {
    setStartsAt(localStart);
    const currentStart = parseAppointmentInstant(startsAt);
    const currentEnd = parseAppointmentInstant(endsAt);
    const duration =
      currentStart && currentEnd && currentEnd.getTime() > currentStart.getTime()
        ? Math.round((currentEnd.getTime() - currentStart.getTime()) / 60_000)
        : defaultDuration;
    const nextEnd = addBerlinMinutes(localStart, duration);
    if (nextEnd) setEndsAt(nextEnd);
  }

  async function onFormSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError(null);
    const value: AppointmentWrite = {
      patientId: Number(patientId),
      title: title.trim(),
      startsAt: startsAt.trim(),
      endsAt: endsAt.trim(),
      location: location.trim(),
      notes: notes.trim(),
    };
    try {
      if (conflicts.length > 0) {
        const accepted = await confirm({
          title: 'Termin überschneidet sich',
          description:
            'Der Zeitraum kollidiert mit einem bestehenden Termin. Der Termin kann trotzdem gespeichert werden.',
          confirmLabel: 'Trotzdem speichern',
          cancelLabel: 'Abbrechen',
        });
        if (!accepted) return;
      }
      await onSubmit(value);
      guard.markSaved();
    } catch (caught: unknown) {
      setError(
        caught instanceof ApiError ? caught.message : 'Der Termin konnte nicht gespeichert werden.',
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <ValidatedForm onSubmit={onFormSubmit} className="appointment-compose">
      {error ? <p className="banner error">{error}</p> : null}
      <div className="appointment-compose-grid">
        <div className="appointment-fields">
          <div className="form-grid flat sized form-rows">
            <label className="field-full">
              <FieldLabel>Patient</FieldLabel>
              <select
                name="patientId"
                required
                value={patientId}
                onChange={(event) => setPatientId(event.target.value)}
              >
                <option value="" disabled>
                  Patient wählen
                </option>
                {choices.map((option) => (
                  <option key={option.id} value={option.id}>
                    {option.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="field-full">
              <FieldLabel>Titel</FieldLabel>
              <input
                name="title"
                required
                maxLength={200}
                value={title}
                onChange={(event) => setTitle(event.target.value)}
              />
            </label>
            <div className="form-row">
              <label className="field-grow">
                <FieldLabel>Beginn</FieldLabel>
                <input
                  name="startsAt"
                  type="datetime-local"
                  required
                  value={startsAt}
                  onChange={(event) => {
                    const next = event.target.value;
                    if (creating) applyStart(next);
                    else setStartsAt(next);
                  }}
                />
              </label>
              <label className="field-grow">
                <FieldLabel>Ende</FieldLabel>
                <input
                  name="endsAt"
                  type="datetime-local"
                  required
                  value={endsAt}
                  data-error={endError(startsAt, endsAt)}
                  onChange={(event) => setEndsAt(event.target.value)}
                />
              </label>
            </div>
            <label className="field-long">
              <FieldLabel>Ort</FieldLabel>
              <input
                name="location"
                maxLength={200}
                value={location}
                onChange={(event) => setLocation(event.target.value)}
              />
            </label>
            <label className="field-full">
              <FieldLabel>Notiz</FieldLabel>
              <textarea
                name="notes"
                maxLength={4000}
                value={notes}
                onChange={(event) => setNotes(event.target.value)}
              />
            </label>
          </div>
          <div className="form-actions">
            {onCancel ? (
              <button type="button" className="button ghost" onClick={onCancel}>
                Abbrechen
              </button>
            ) : null}
            <button type="submit" className="button" disabled={saving}>
              {saving ? 'Speichert …' : submitLabel}
            </button>
          </div>
        </div>
        <div className="appointment-calendar">
          <AppointmentWeekCalendar
            startsAt={startsAt}
            endsAt={endsAt}
            excludeId={excludeId}
            draftLabel={excludeId ? 'Dieser Termin' : 'Neuer Termin'}
            onPick={applyStart}
            onItems={setWeekItems}
          />
          {conflicts.length > 0 ? (
            <p className="banner error" role="status">
              Warnung: Der gewählte Zeitraum überschneidet sich mit einem bestehenden Termin.
            </p>
          ) : null}
        </div>
      </div>
    </ValidatedForm>
  );
}

function overlappingItems(
  items: AppointmentCalendarItem[],
  startsAt: string,
  endsAt: string,
  excludeId?: number,
): AppointmentCalendarItem[] {
  const start = parseAppointmentInstant(startsAt);
  const end = parseAppointmentInstant(endsAt);
  if (!start || !end || end.getTime() <= start.getTime()) return [];
  return items.filter(
    (item) =>
      item.id !== excludeId &&
      item.status !== 'cancelled' &&
      (rangesOverlap(start, end, new Date(item.startsAt), new Date(item.endsAt)) ||
        (item.proposedStartsAt && item.proposedEndsAt
          ? rangesOverlap(
              start,
              end,
              new Date(item.proposedStartsAt),
              new Date(item.proposedEndsAt),
            )
          : false)),
  );
}
