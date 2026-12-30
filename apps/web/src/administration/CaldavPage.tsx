import { useEffect, useState, type FormEvent } from 'react';
import {
  syncRunStatusLabel,
  type CaldavJobOverview,
  type CaldavJobView,
  type CaldavSettingsView,
  type CaldavTestResult,
  type SyncRunView,
} from '@hp/shared';
import { toast } from 'sonner';
import { ApiError, api } from '../api';
import { publishTasksChanged } from '../appointments/task-count';
import { useSavedBaseline } from '../components/unsaved-changes';
import { SwitchField } from '../components/switch';
import { formatBerlinDateTime } from '../appointments/format';
import { FieldLabel, ValidatedForm } from '../components/validated-form';

const empty: CaldavSettingsView = {
  calendarUrl: '',
  username: '',
  passwordSet: false,
  lookbackDays: 30,
  lastImportAt: null,
};

export function CaldavPage() {
  const [settings, setSettings] = useState<CaldavSettingsView>(empty);
  const [password, setPassword] = useState('');
  const markSaved = useSavedBaseline({ settings, password });
  const [job, setJob] = useState<CaldavJobOverview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [running, setRunning] = useState(false);
  const [ready, setReady] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setError(null);
    Promise.all([
      api<CaldavSettingsView>('/api/admin/caldav', { signal: controller.signal }),
      api<CaldavJobOverview>('/api/admin/caldav/job', { signal: controller.signal }),
    ])
      .then(([stored, overview]) => {
        setSettings(stored);
        markSaved({ settings: stored, password: '' });
        setJob(overview);
      })
      .catch((caught: unknown) => {
        if (caught instanceof DOMException && caught.name === 'AbortError') return;
        setError(
          caught instanceof ApiError ? caught.message : 'Der Kalender ist nicht erreichbar.',
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) setReady(true);
      });
    return () => controller.abort();
  }, [reloadKey]);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const saved = await api<CaldavSettingsView>('/api/admin/caldav', {
        method: 'PUT',
        body: JSON.stringify({
          calendarUrl: settings.calendarUrl,
          username: settings.username,
          password: password.length > 0 ? password : null,
          lookbackDays: settings.lookbackDays,
        }),
      });
      setSettings(saved);
      setPassword('');
      markSaved({ settings: saved, password: '' });
      toast.success('Kalender gespeichert.');
    } catch (caught: unknown) {
      setError(
        caught instanceof ApiError ? caught.message : 'Der Kalender wurde nicht gespeichert.',
      );
    } finally {
      setSaving(false);
    }
  }

  async function onTest() {
    setTesting(true);
    setError(null);
    setNotice(null);
    try {
      const result = await api<CaldavTestResult>('/api/admin/caldav/test', { method: 'POST' });
      setNotice(`Verbindung steht. Kalender: ${result.displayName}.`);
    } catch (caught: unknown) {
      setError(caught instanceof ApiError ? caught.message : 'Die Verbindung ist fehlgeschlagen.');
    } finally {
      setTesting(false);
    }
  }

  async function onEnabled(next: boolean) {
    const previous = job?.job.enabled ?? false;
    setJob((current) =>
      current ? { ...current, job: { ...current.job, enabled: next } } : current,
    );
    setError(null);
    try {
      const saved = await api<CaldavJobView>('/api/admin/caldav/job', {
        method: 'PATCH',
        body: JSON.stringify({ enabled: next }),
      });
      setJob((current) => (current ? { ...current, job: saved } : current));
    } catch (caught: unknown) {
      setJob((current) =>
        current ? { ...current, job: { ...current.job, enabled: previous } } : current,
      );
      setError(
        caught instanceof ApiError ? caught.message : 'Der Zeitplan wurde nicht gespeichert.',
      );
    }
  }

  async function onRun() {
    setRunning(true);
    setError(null);
    try {
      const result = await api<SyncRunView>('/api/admin/caldav/job/run', { method: 'POST' });
      publishTasksChanged();
      toast.success(`Abgleich: ${syncRunStatusLabel(result.status)}.`);
      setReloadKey((value) => value + 1);
    } catch (caught: unknown) {
      setError(
        caught instanceof ApiError ? caught.message : 'Der Abgleich konnte nicht gestartet werden.',
      );
    } finally {
      setRunning(false);
    }
  }

  const lastRun = job?.runs[0];

  return (
    <section className="page">
      <header className="page-head">
        <div>
          <h1>Kalender (CalDAV)</h1>
          <p className="muted">
            Hier wird ein externer Kalender über das CalDAV-Protokoll angebunden. Bestätigte
            Praxistermine werden dorthin übertragen. Das Passwort wird verschlüsselt gespeichert und
            nicht wieder angezeigt.
            {settings.passwordSet ? ' Ein leeres Feld lässt es unverändert.' : ''}
          </p>
        </div>
      </header>
      {error ? <p className="banner error">{error}</p> : null}
      {notice ? <p className="banner debug">{notice}</p> : null}
      {!ready ? <p className="muted">Kalendereinstellungen werden geladen …</p> : null}
      {job ? (
        <div className="sections">
          <ValidatedForm className="panel stack" onSubmit={onSubmit}>
            <h2>Zugang</h2>
            <div className="form-grid flat sized">
              <label className="field-full">
                <FieldLabel>CalDAV-Kalenderadresse</FieldLabel>
                <input
                  name="calendarUrl"
                  type="url"
                  required
                  autoComplete="off"
                  placeholder="https://cloud.beispiel.de/remote.php/dav/calendars/<benutzer>/<kalender>/"
                  value={settings.calendarUrl}
                  onChange={(event) =>
                    setSettings((current) => ({ ...current, calendarUrl: event.target.value }))
                  }
                />
                <span className="field-help">
                  Beispiel:
                  https://cloud.beispiel.de/remote.php/dav/calendars/&lt;benutzer&gt;/&lt;kalender&gt;/
                  (Nextcloud). Bei anderen Diensten (z. B. Synology, Apple iCloud) steht die Adresse
                  in den Einstellungen des jeweiligen Kalenders. Bitte die Adresse des einzelnen
                  Kalenders eintragen, nicht die der Weboberfläche.
                </span>
              </label>
              <label className="field-long">
                <FieldLabel>Benutzer</FieldLabel>
                <input
                  name="username"
                  autoComplete="off"
                  required
                  value={settings.username}
                  onChange={(event) =>
                    setSettings((current) => ({ ...current, username: event.target.value }))
                  }
                />
              </label>
              <label className="field-long">
                <FieldLabel>Passwort</FieldLabel>
                <input
                  name="password"
                  type="password"
                  autoComplete="new-password"
                  value={password}
                  placeholder={settings.passwordSet ? 'Gesetzt, unverändert lassen' : ''}
                  onChange={(event) => setPassword(event.target.value)}
                />
              </label>
              <label className="field-medium">
                <FieldLabel>Rückblick für Import und Export</FieldLabel>
                <select
                  name="lookbackDays"
                  value={settings.lookbackDays}
                  onChange={(event) =>
                    setSettings((current) => ({
                      ...current,
                      lookbackDays: Number(
                        event.target.value,
                      ) as CaldavSettingsView['lookbackDays'],
                    }))
                  }
                >
                  <option value={0}>Nur ab heute</option>
                  <option value={7}>1 Woche</option>
                  <option value={14}>2 Wochen</option>
                  <option value={30}>1 Monat</option>
                  <option value={90}>3 Monate</option>
                </select>
              </label>
            </div>
            <div className="form-actions">
              <button
                type="button"
                className="button ghost"
                disabled={!ready || !settings.passwordSet || testing}
                onClick={() => void onTest()}
              >
                {testing ? 'Prüft …' : 'Verbindung prüfen'}
              </button>
              <button type="submit" className="button" disabled={saving || !ready}>
                {saving ? 'Speichert …' : 'Speichern'}
              </button>
            </div>
          </ValidatedForm>
          <section className="panel stack">
            <h2>Abgleich</h2>
            <p className="muted">
              {job
                ? `Der Abgleich läuft ${job.job.scheduleLabel} (Zeitzone Europe/Berlin). Ein ausgeschalteter Zeitplan startet nicht. „Jetzt synchronisieren“ startet ihn trotzdem.`
                : 'Zeitplan wird geladen …'}
            </p>
            <p className="muted">
              Letzter erfolgreicher Import:{' '}
              {settings.lastImportAt ? formatBerlinDateTime(settings.lastImportAt) : 'noch keiner'}
            </p>
            <SwitchField
              checked={job?.job.enabled ?? false}
              disabled={!ready || !job}
              label="Zeitplan"
              onChange={(next) => void onEnabled(next)}
            />
            <div className="form-actions">
              <button
                type="button"
                className="button"
                disabled={!ready || running || job?.job.running}
                onClick={() => void onRun()}
              >
                {running || job?.job.running ? 'läuft …' : 'Jetzt synchronisieren'}
              </button>
            </div>
          </section>
          <section className="panel stack">
            <h2>Protokoll</h2>
            {lastRun ? (
              <details className="protocol-log">
                <summary>
                  Letzter Lauf: {formatBerlinDateTime(lastRun.startedAt)}{' '}
                  {lastRun.status === 'failed' ? (
                    <strong className="pill bad">{syncRunStatusLabel(lastRun.status)}</strong>
                  ) : (
                    <span className="muted">· {syncRunStatusLabel(lastRun.status)}</span>
                  )}
                </summary>
                <div className="table-wrap">
                  <table className="data">
                    <thead>
                      <tr>
                        <th>Beginn</th>
                        <th>Auslöser</th>
                        <th>Status</th>
                        <th>Protokoll</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(job?.runs ?? []).map((run) => (
                        <tr key={run.id}>
                          <td>{formatBerlinDateTime(run.startedAt)}</td>
                          <td>{run.trigger === 'manual' ? 'manuell' : 'Zeitplan'}</td>
                          <td>{syncRunStatusLabel(run.status)}</td>
                          <td>
                            {run.protocol ? <pre className="protocol">{run.protocol}</pre> : '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </details>
            ) : (
              <p className="muted">Noch kein Lauf.</p>
            )}
          </section>
        </div>
      ) : null}
    </section>
  );
}
