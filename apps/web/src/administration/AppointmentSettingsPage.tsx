import { useEffect, useState, type FormEvent } from 'react';
import {
  APPOINTMENT_DEFAULT_DURATION_MINUTES,
  APPOINTMENT_DURATION_MAX,
  APPOINTMENT_DURATION_MIN,
  APPOINTMENT_REMINDER_DAYS_DEFAULT,
  APPOINTMENT_REMINDER_DAYS_MAX,
  APPOINTMENT_REMINDER_DAYS_MIN,
  APPOINTMENT_REMINDER_SCHEDULE_LABEL,
  appointmentDurationError,
  appointmentReminderDaysError,
  calendarDayDraftErrors,
  calendarHoursChanged,
  withCalendarHoursDraft,
  DEFAULT_CALENDAR_HOURS,
  type AppointmentReminderPendingView,
  type AppointmentReminderRunView,
  type AppointmentSettings,
  type CalendarDayHours,
  type PrivacySettings,
} from '@hp/shared';
import { toast } from 'sonner';
import { ApiError, api } from '../api';
import { Switch } from '../components/switch';
import { TimeField } from '../components/time-field';
import { useUnsavedChanges } from '../components/unsaved-changes';
import { FieldLabel, ValidatedForm, UnitInput } from '../components/validated-form';
import { useConfirm } from '../components/confirm-dialog';
import { FormActions, PageHead, Panel } from '../components/page-layout';

const EMPTY: AppointmentSettings = {
  defaultDurationMinutes: APPOINTMENT_DEFAULT_DURATION_MINUTES,
  reminderDays: APPOINTMENT_REMINDER_DAYS_DEFAULT,
  calendarHours: DEFAULT_CALENDAR_HOURS,
};

const WEEKDAYS = ['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag', 'Sonntag'];

export function AppointmentSettingsPage() {
  const confirm = useConfirm();
  const [settings, setSettings] = useState<AppointmentSettings>(EMPTY);
  const [durationText, setDurationText] = useState(String(EMPTY.defaultDurationMinutes));
  const [reminderText, setReminderText] = useState(String(EMPTY.reminderDays));
  const [privacy, setPrivacy] = useState<PrivacySettings | null>(null);
  const [capacityText, setCapacityText] = useState('2400');
  const [ready, setReady] = useState(false);
  const [saving, setSaving] = useState(false);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hours, setHours] = useState<CalendarDayHours[]>(EMPTY.calendarHours);
  const [hoursError, setHoursError] = useState<string | null>(null);

  const defaultsChanged =
    durationText !== String(settings.defaultDurationMinutes) ||
    reminderText !== String(settings.reminderDays);
  const capacityChanged =
    privacy !== null && capacityText !== String(privacy.weeklyCapacityMinutes);
  useUnsavedChanges(
    privacy !== null &&
      (defaultsChanged || capacityChanged || calendarHoursChanged(settings.calendarHours, hours)),
  );

  useEffect(() => {
    const controller = new AbortController();
    Promise.all([
      api<AppointmentSettings>('/api/admin/appointment-settings', { signal: controller.signal }),
      api<PrivacySettings>('/api/admin/privacy-settings', { signal: controller.signal }),
    ])
      .then(([stored, privacySettings]) => {
        setSettings(stored);
        setHours(stored.calendarHours);
        setDurationText(String(stored.defaultDurationMinutes));
        setReminderText(String(stored.reminderDays));
        setPrivacy(privacySettings);
        setCapacityText(String(privacySettings.weeklyCapacityMinutes));
      })
      .catch((caught: unknown) => {
        if (caught instanceof DOMException && caught.name === 'AbortError') return;
        setError(
          caught instanceof ApiError ? caught.message : 'Die Einstellungen sind nicht erreichbar.',
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) setReady(true);
      });
    return () => controller.abort();
  }, []);

  function putSettings(next: AppointmentSettings) {
    return api<AppointmentSettings>('/api/admin/appointment-settings', {
      method: 'PUT',
      body: JSON.stringify(next),
    });
  }

  async function saveDefaults(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!privacy) return;
    const duration = Number(durationText);
    const reminder = Number(reminderText);
    const weeklyCapacityMinutes = Number(capacityText);
    const problem =
      appointmentDurationError(duration) ??
      appointmentReminderDaysError(reminder) ??
      (!Number.isInteger(weeklyCapacityMinutes) ||
      weeklyCapacityMinutes < 60 ||
      weeklyCapacityMinutes > 10080
        ? 'Die Wochenkapazität liegt zwischen 60 und 10080 Minuten.'
        : null);
    setError(problem);
    if (problem) return;
    setSaving(true);
    try {
      if (defaultsChanged) {
        const stored = await putSettings({
          ...settings,
          defaultDurationMinutes: duration,
          reminderDays: reminder,
        });
        setSettings(stored);
        setDurationText(String(stored.defaultDurationMinutes));
        setReminderText(String(stored.reminderDays));
      }
      if (capacityChanged) {
        const stored = await api<PrivacySettings>('/api/admin/privacy-settings', {
          method: 'PUT',
          body: JSON.stringify({ ...privacy, weeklyCapacityMinutes }),
        });
        setPrivacy(stored);
        setCapacityText(String(stored.weeklyCapacityMinutes));
      }
      toast.success('Termineinstellungen gespeichert.');
    } catch (caught: unknown) {
      setError(
        caught instanceof ApiError ? caught.message : 'Die Einstellung wurde nicht gespeichert.',
      );
    } finally {
      setSaving(false);
    }
  }

  function changeDay(weekday: number, change: Partial<CalendarDayHours>) {
    setHoursError(null);
    setHours((current) =>
      current.map((item) => (item.weekday === weekday ? { ...item, ...change } : item)),
    );
  }

  async function saveHours(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const next = withCalendarHoursDraft(settings, hours);
    if (!next) {
      setHoursError('Bitte die markierten Kalenderzeiten korrigieren.');
      event.currentTarget.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
      return;
    }
    setSaving(true);
    setHoursError(null);
    try {
      const stored = await putSettings(next);
      setSettings(stored);
      setHours(stored.calendarHours);
      toast.success('Kalenderzeiten gespeichert.');
    } catch (caught: unknown) {
      setHoursError(
        caught instanceof ApiError
          ? caught.message
          : 'Die Kalenderzeiten wurden nicht gespeichert.',
      );
    } finally {
      setSaving(false);
    }
  }

  async function onRun() {
    setError(null);
    let count: number | null = null;
    try {
      count = (
        await api<AppointmentReminderPendingView>('/api/admin/appointment-reminders/pending')
      ).count;
    } catch {
      count = null;
    }
    const accepted = await confirm({
      title: 'Erinnerungen jetzt versenden?',
      description:
        count === null
          ? 'Die fälligen Terminerinnerungen werden jetzt per E-Mail an die Patienten versendet.'
          : count === 0
            ? 'Derzeit ist keine Terminerinnerung fällig. Es wird keine E-Mail versendet.'
            : count === 1
              ? 'Eine fällige Terminerinnerung wird jetzt per E-Mail an den Patienten versendet.'
              : `${count} fällige Terminerinnerungen werden jetzt per E-Mail an die Patienten versendet.`,
      confirmLabel: 'Jetzt versenden',
    });
    if (!accepted) return;
    setRunning(true);
    try {
      const result = await api<AppointmentReminderRunView>('/api/admin/appointment-reminders/run', {
        method: 'POST',
      });
      toast.success(
        `Erinnerungen: ${result.sent} gesendet, ${result.failed} fehlgeschlagen, ${result.skipped} übersprungen.`,
      );
    } catch (caught: unknown) {
      setError(
        caught instanceof ApiError
          ? caught.message
          : 'Die Terminerinnerungen konnten nicht gestartet werden.',
      );
    } finally {
      setRunning(false);
    }
  }

  return (
    <section className="page">
      <PageHead
        title="Termineinstellungen"
        subtitle="Jeder Abschnitt wird mit „Speichern“ übernommen. Die Standardlänge gilt nur für neue Termine."
      />
      {error ? <p className="banner error">{error}</p> : null}
      {!ready ? <p className="muted">Termineinstellungen werden geladen …</p> : null}
      <div className="sections">
        {privacy ? (
          <>
            <Panel title="Vorgaben und Kapazität">
              <ValidatedForm
                className="stack"
                noValidate
                onSubmit={(event) => void saveDefaults(event)}
              >
                <div className="form-grid flat even three">
                  <label>
                    <FieldLabel>Standardlänge neuer Termine</FieldLabel>
                    <UnitInput unit="Min.">
                      <input
                        name="defaultDurationMinutes"
                        required
                        type="number"
                        min={APPOINTMENT_DURATION_MIN}
                        max={APPOINTMENT_DURATION_MAX}
                        step={1}
                        disabled={!ready || saving}
                        value={durationText}
                        onChange={(event) => setDurationText(event.target.value)}
                      />
                    </UnitInput>
                  </label>
                  <label>
                    <FieldLabel>Terminerinnerung vor dem Termin</FieldLabel>
                    <UnitInput unit="Tage">
                      <input
                        name="reminderDays"
                        required
                        type="number"
                        min={APPOINTMENT_REMINDER_DAYS_MIN}
                        max={APPOINTMENT_REMINDER_DAYS_MAX}
                        step={1}
                        disabled={!ready || saving}
                        value={reminderText}
                        onChange={(event) => setReminderText(event.target.value)}
                      />
                    </UnitInput>
                  </label>
                  <label>
                    <FieldLabel>Wochenkapazität</FieldLabel>
                    <UnitInput unit="Min.">
                      <input
                        name="weeklyCapacityMinutes"
                        required
                        type="number"
                        min={60}
                        max={10080}
                        step={1}
                        disabled={!ready || saving || !privacy}
                        value={capacityText}
                        onChange={(event) => setCapacityText(event.target.value)}
                      />
                    </UnitInput>
                  </label>
                </div>
                <FormActions
                  mode="edit"
                  saving={saving}
                  dirty={defaultsChanged || capacityChanged}
                />
              </ValidatedForm>
            </Panel>
            <Panel title="Kalenderzeiten">
              <ValidatedForm
                className="stack"
                noValidate
                onSubmit={(event) => void saveHours(event)}
              >
                <p className="muted">
                  Beginn und Ende je Wochentag. Geschlossene Tage erscheinen gedämpft.
                </p>
                <div className="calendar-hours">
                  <div className="calendar-hours-row calendar-hours-head muted" aria-hidden>
                    <span>Tag</span>
                    <span>Geöffnet</span>
                    <span>Beginn</span>
                    <span>Ende</span>
                  </div>
                  {hours.map((day, index) => {
                    const errors = calendarDayDraftErrors(day);
                    return (
                      <div
                        key={day.weekday}
                        className="calendar-hours-row"
                        role="group"
                        aria-label={WEEKDAYS[index]}
                      >
                        <span>{WEEKDAYS[index]}</span>
                        <Switch
                          checked={!day.closed}
                          label={`${WEEKDAYS[index]} geöffnet`}
                          disabled={!ready || saving}
                          onChange={(isOpen) => changeDay(day.weekday, { closed: !isOpen })}
                        />
                        <TimeField
                          label={`${WEEKDAYS[index]} Beginn`}
                          value={day.start}
                          disabled={!ready || saving || day.closed}
                          error={errors.start}
                          onChange={(start) => changeDay(day.weekday, { start })}
                        />
                        <TimeField
                          label={`${WEEKDAYS[index]} Ende`}
                          value={day.end}
                          disabled={!ready || saving || day.closed}
                          error={errors.end}
                          onChange={(end) => changeDay(day.weekday, { end })}
                        />
                      </div>
                    );
                  })}
                </div>
                {hoursError ? (
                  <p className="banner error" role="alert">
                    {hoursError}
                  </p>
                ) : null}
                <FormActions
                  mode="edit"
                  saving={saving}
                  dirty={calendarHoursChanged(settings.calendarHours, hours)}
                />
              </ValidatedForm>
            </Panel>
          </>
        ) : null}
        <Panel title="Erinnerungen">
          <p className="muted">
            Der Job prüft {APPOINTMENT_REMINDER_SCHEDULE_LABEL} in Europe/Berlin und versendet
            Erinnerungen an bestätigte Termine.
          </p>
          <div className="form-actions">
            <button
              type="button"
              className="button ghost"
              disabled={!ready || running}
              onClick={() => void onRun()}
            >
              {running ? 'läuft …' : 'Jetzt ausführen'}
            </button>
          </div>
        </Panel>
      </div>
    </section>
  );
}
