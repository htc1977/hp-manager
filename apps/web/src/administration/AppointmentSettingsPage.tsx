import { useEffect, useRef, useState } from 'react';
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
  calendarHoursError,
  DEFAULT_CALENDAR_HOURS,
  type AppointmentReminderRunView,
  type AppointmentSettings,
  type CalendarDayHours,
  type PrivacySettings,
} from '@hp/shared';
import { toast } from 'sonner';
import { ApiError, api } from '../api';
import { Switch } from '../components/switch';
import { TimeField } from '../components/time-field';

const EMPTY: AppointmentSettings = {
  defaultDurationMinutes: APPOINTMENT_DEFAULT_DURATION_MINUTES,
  reminderDays: APPOINTMENT_REMINDER_DAYS_DEFAULT,
  calendarHours: DEFAULT_CALENDAR_HOURS,
};

const WEEKDAYS = ['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag', 'Sonntag'];

export function AppointmentSettingsPage() {
  const [settings, setSettings] = useState<AppointmentSettings>(EMPTY);
  const [durationText, setDurationText] = useState(String(EMPTY.defaultDurationMinutes));
  const [reminderText, setReminderText] = useState(String(EMPTY.reminderDays));
  const [privacy, setPrivacy] = useState<PrivacySettings | null>(null);
  const [capacityText, setCapacityText] = useState('2400');
  const [ready, setReady] = useState(false);
  const [saving, setSaving] = useState(false);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hourErrors, setHourErrors] = useState<Record<string, string>>({});
  const timer = useRef<number | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    Promise.all([
      api<AppointmentSettings>('/api/admin/appointment-settings', { signal: controller.signal }),
      api<PrivacySettings>('/api/admin/privacy-settings', { signal: controller.signal }),
    ])
      .then(([stored, privacySettings]) => {
        setSettings(stored);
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
    return () => {
      controller.abort();
      if (timer.current !== null) window.clearTimeout(timer.current);
    };
  }, []);

  async function save(next: AppointmentSettings) {
    const previous = settings;
    setSettings(next);
    setSaving(true);
    setError(null);
    try {
      const stored = await api<AppointmentSettings>('/api/admin/appointment-settings', {
        method: 'PUT',
        body: JSON.stringify(next),
      });
      setSettings(stored);
      setDurationText(String(stored.defaultDurationMinutes));
      setReminderText(String(stored.reminderDays));
      toast.success('Termineinstellungen gespeichert.');
    } catch (caught: unknown) {
      setSettings(previous);
      setDurationText(String(previous.defaultDurationMinutes));
      setReminderText(String(previous.reminderDays));
      setError(
        caught instanceof ApiError ? caught.message : 'Die Einstellung wurde nicht gespeichert.',
      );
    } finally {
      setSaving(false);
    }
  }

  function scheduleSave(nextDuration: string, nextReminder: string) {
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      timer.current = null;
      const duration = Number(nextDuration);
      const reminder = Number(nextReminder);
      const durationProblem = appointmentDurationError(duration);
      const reminderProblem = appointmentReminderDaysError(reminder);
      if (durationProblem || reminderProblem) {
        setError(durationProblem ?? reminderProblem);
        setDurationText(String(settings.defaultDurationMinutes));
        setReminderText(String(settings.reminderDays));
        return;
      }
      if (duration === settings.defaultDurationMinutes && reminder === settings.reminderDays) {
        return;
      }
      void save({
        defaultDurationMinutes: duration,
        reminderDays: reminder,
        calendarHours: settings.calendarHours,
      });
    }, 250);
  }

  function saveHours(calendarHours: CalendarDayHours[], fieldKey?: string): string | null {
    const problem = calendarHoursError(calendarHours);
    if (problem) {
      if (fieldKey) setHourErrors((current) => ({ ...current, [fieldKey]: problem }));
      else setError(problem);
      return problem;
    }
    if (fieldKey) {
      setHourErrors((current) => {
        const next = { ...current };
        delete next[fieldKey];
        return next;
      });
    }
    void save({ ...settings, calendarHours });
    return null;
  }

  async function saveCapacity() {
    if (!privacy) return;
    const weeklyCapacityMinutes = Number(capacityText);
    if (
      !Number.isInteger(weeklyCapacityMinutes) ||
      weeklyCapacityMinutes < 60 ||
      weeklyCapacityMinutes > 10080
    ) {
      setError('Die Wochenkapazität liegt zwischen 60 und 10080 Minuten.');
      setCapacityText(String(privacy.weeklyCapacityMinutes));
      return;
    }
    if (weeklyCapacityMinutes === privacy.weeklyCapacityMinutes) return;
    setSaving(true);
    setError(null);
    try {
      const stored = await api<PrivacySettings>('/api/admin/privacy-settings', {
        method: 'PUT',
        body: JSON.stringify({ ...privacy, weeklyCapacityMinutes }),
      });
      setPrivacy(stored);
      setCapacityText(String(stored.weeklyCapacityMinutes));
      toast.success('Wochenkapazität gespeichert.');
    } catch (caught: unknown) {
      setCapacityText(String(privacy.weeklyCapacityMinutes));
      setError(
        caught instanceof ApiError
          ? caught.message
          : 'Die Wochenkapazität wurde nicht gespeichert.',
      );
    } finally {
      setSaving(false);
    }
  }

  async function onRun() {
    setRunning(true);
    setError(null);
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
      <header className="page-head">
        <div>
          <h1>Termine</h1>
          <p className="muted">
            Standardlänge, Erinnerungszeitraum, Wochenkapazität und Kalenderzeiten speichern sofort.
            Die Standardlänge gilt nur für neue Termine.
          </p>
        </div>
      </header>
      {error ? <p className="banner error">{error}</p> : null}
      {!ready ? <p className="muted">Termineinstellungen werden geladen …</p> : null}
      {privacy ? (
        <>
          <div className="panel">
            <div className="form-grid flat">
              <label>
                Standardlänge neuer Termine in Minuten
                <input
                  name="defaultDurationMinutes"
                  type="number"
                  min={APPOINTMENT_DURATION_MIN}
                  max={APPOINTMENT_DURATION_MAX}
                  step={1}
                  disabled={!ready || saving}
                  value={durationText}
                  onChange={(event) => {
                    const next = event.target.value;
                    setDurationText(next);
                    scheduleSave(next, reminderText);
                  }}
                  onBlur={() => scheduleSave(durationText, reminderText)}
                />
              </label>
              <label>
                Terminerinnerung in Tagen vor dem Termin
                <input
                  name="reminderDays"
                  type="number"
                  min={APPOINTMENT_REMINDER_DAYS_MIN}
                  max={APPOINTMENT_REMINDER_DAYS_MAX}
                  step={1}
                  disabled={!ready || saving}
                  value={reminderText}
                  onChange={(event) => {
                    const next = event.target.value;
                    setReminderText(next);
                    scheduleSave(durationText, next);
                  }}
                  onBlur={() => scheduleSave(durationText, reminderText)}
                />
              </label>
              <label>
                Wochenkapazität in Minuten
                <input
                  name="weeklyCapacityMinutes"
                  type="number"
                  min={60}
                  max={10080}
                  step={1}
                  disabled={!ready || saving || !privacy}
                  value={capacityText}
                  onChange={(event) => setCapacityText(event.target.value)}
                  onBlur={() => void saveCapacity()}
                />
              </label>
            </div>
          </div>
          <h2>Kalenderzeiten</h2>
          <div className="panel">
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
              {settings.calendarHours.map((day, index) => (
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
                    onChange={(isOpen) =>
                      saveHours(
                        settings.calendarHours.map((item) =>
                          item.weekday === day.weekday ? { ...item, closed: !isOpen } : item,
                        ),
                      )
                    }
                  />
                  <TimeField
                    label={`${WEEKDAYS[index]} Beginn`}
                    value={day.start}
                    disabled={!ready || saving || day.closed}
                    error={hourErrors[`${day.weekday}-start`] ?? null}
                    onCommit={(start) =>
                      saveHours(
                        settings.calendarHours.map((item) =>
                          item.weekday === day.weekday ? { ...item, start } : item,
                        ),
                        `${day.weekday}-start`,
                      )
                    }
                  />
                  <TimeField
                    label={`${WEEKDAYS[index]} Ende`}
                    value={day.end}
                    disabled={!ready || saving || day.closed}
                    error={hourErrors[`${day.weekday}-end`] ?? null}
                    onCommit={(end) =>
                      saveHours(
                        settings.calendarHours.map((item) =>
                          item.weekday === day.weekday ? { ...item, end } : item,
                        ),
                        `${day.weekday}-end`,
                      )
                    }
                  />
                </div>
              ))}
            </div>
          </div>
        </>
      ) : null}
      <h2>Erinnerungen</h2>
      <div className="panel">
        <p className="muted">
          Der Job prüft {APPOINTMENT_REMINDER_SCHEDULE_LABEL} in Europe/Berlin und versendet
          Erinnerungen an bestätigte Termine.
        </p>
        <div className="form-actions">
          <button
            type="button"
            className="button"
            disabled={!ready || running}
            onClick={() => void onRun()}
          >
            {running ? 'läuft …' : 'Jetzt ausführen'}
          </button>
        </div>
      </div>
    </section>
  );
}
