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
          <p className="muted">Der Schalter speichert sofort. Passwörter stehen hier nicht.</p>
        </div>
      </header>
      {error ? <p className="banner error">{error}</p> : null}
      <SwitchField
        checked={enabled}
        disabled={!ready || saving}
        label={enabled ? 'Versand-Debugmodus ausschalten' : 'Versand-Debugmodus einschalten'}
        onChange={onChange}
      />
    </section>
  );
}
