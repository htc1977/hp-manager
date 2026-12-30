import { useEffect, useState } from 'react';
import type { MailDebugSettings } from '@hp/shared';
import { ApiError, api } from '../api';
import { SwitchField } from '../components/switch';
import { publishMailDebug } from './mail-debug-event';

export function MailDebugPage() {
  const [enabled, setEnabled] = useState(false);
  const [ready, setReady] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    api<MailDebugSettings>('/api/admin/mail-debug', { signal: controller.signal })
      .then((row) => {
        setEnabled(row.enabled);
        publishMailDebug(row.enabled);
      })
      .catch((caught: unknown) => {
        if (caught instanceof DOMException && caught.name === 'AbortError') return;
        setError(
          caught instanceof ApiError ? caught.message : 'Die Einstellung ist nicht erreichbar.',
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) setReady(true);
      });
    return () => controller.abort();
  }, []);

  async function onChange(next: boolean) {
    const previous = enabled;
    setEnabled(next);
    setSaving(true);
    setError(null);
    try {
      const saved = await api<MailDebugSettings>('/api/admin/mail-debug', {
        method: 'PUT',
        body: JSON.stringify({ enabled: next }),
      });
      setEnabled(saved.enabled);
      publishMailDebug(saved.enabled);
    } catch (caught: unknown) {
      setEnabled(previous);
      setError(
        caught instanceof ApiError ? caught.message : 'Die Einstellung wurde nicht gespeichert.',
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="page">
      <header className="page-head">
        <div>
          <h1>Versand-Debugmodus</h1>
          <p className="muted">Der Schalter speichert sofort.</p>
        </div>
      </header>
      {error ? <p className="banner error">{error}</p> : null}
      <section className="panel stack">
        <h2>Mails abfangen</h2>
        <p>
          Ist der Debugmodus an, werden Mails zu Rechnungen, Zahlungserinnerungen, Terminen,
          Anamnesen und zum Patientenportal sowie alle Anmelde- und Download-Codes nicht versendet.
          Die Empfänger erhalten nichts, in der Anwendung gelten die Mails aber als versendet.
        </p>
        <p>
          Jede abgefangene Mail liegt mit Empfängeradresse als Text- und HTML-Datei im Verzeichnis{' '}
          <code>/_debug</code> auf dem Server, im Docker-Betrieb also im Container der Anwendung.
          PDF und YAML von Rechnungen, die in dieser Zeit entstehen, liegen im Unterordner{' '}
          <code>_debug</code> des Rechnungsverzeichnisses.
        </p>
        <p>
          Ausgenommen sind Mails zum Zurücksetzen des Passworts und die SMTP-Testmail: Sie gehen
          weiterhin an die echten Empfänger.
        </p>
        <SwitchField
          checked={enabled}
          disabled={!ready || saving}
          label={enabled ? 'Versand-Debugmodus ausschalten' : 'Versand-Debugmodus einschalten'}
          onChange={onChange}
        />
      </section>
    </section>
  );
}
