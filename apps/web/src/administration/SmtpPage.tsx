import { useEffect, useState, type FormEvent } from 'react';
import type { SmtpSettingsView } from '@onex/shared';
import { ApiError, api } from '../api';
import { SwitchField } from '../components/switch';

const empty: SmtpSettingsView = {
  host: '',
  port: null,
  secure: true,
  user: '',
  fromAddress: '',
  fromName: '',
  passwordSet: false,
};

export function SmtpPage() {
  const [settings, setSettings] = useState<SmtpSettingsView>(empty);
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [ready, setReady] = useState(false);
  const [stored, setStored] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    api<SmtpSettingsView>('/api/admin/smtp', { signal: controller.signal })
      .then((row) => {
        setSettings(row);
        setStored(row.host.trim().length > 0);
      })
      .catch((caught: unknown) => {
        if (caught instanceof DOMException && caught.name === 'AbortError') return;
        setError(caught instanceof ApiError ? caught.message : 'SMTP ist nicht erreichbar.');
      })
      .finally(() => {
        if (!controller.signal.aborted) setReady(true);
      });
    return () => controller.abort();
  }, []);

  async function onSecure(next: boolean) {
    const previous = settings.secure;
    setSettings((current) => ({ ...current, secure: next }));
    setError(null);
    if (!stored) return;
    try {
      const saved = await api<SmtpSettingsView>('/api/admin/smtp/secure', {
        method: 'PATCH',
        body: JSON.stringify({ secure: next }),
      });
      setSettings(saved);
    } catch (caught: unknown) {
      setSettings((current) => ({ ...current, secure: previous }));
      setError(caught instanceof ApiError ? caught.message : 'TLS wurde nicht gespeichert.');
    }
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const saved = await api<SmtpSettingsView>('/api/admin/smtp', {
        method: 'PUT',
        body: JSON.stringify({
          host: settings.host,
          port: Number(settings.port),
          secure: settings.secure,
          user: settings.user,
          password: password.length > 0 ? password : null,
          fromAddress: settings.fromAddress,
          fromName: settings.fromName,
        }),
      });
      setSettings(saved);
      setStored(true);
      setPassword('');
    } catch (caught: unknown) {
      setError(caught instanceof ApiError ? caught.message : 'SMTP wurde nicht gespeichert.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="page">
      <header className="page-head">
        <div>
          <h1>SMTP-Versand</h1>
          <p className="muted">
            Das Passwort wird verschlüsselt gespeichert und nicht wieder angezeigt.
            {settings.passwordSet ? ' Ein leeres Feld lässt es unverändert.' : ''}
          </p>
        </div>
      </header>
      {error ? <p className="banner error">{error}</p> : null}
      <form className="panel" onSubmit={onSubmit}>
        <div className="form-grid flat">
          <label className="span-2">
            Host
            <input
              name="host"
              required
              value={settings.host}
              onChange={(event) =>
                setSettings((current) => ({ ...current, host: event.target.value }))
              }
            />
          </label>
          <label>
            Port
            <input
              name="port"
              type="number"
              required
              min={1}
              max={65535}
              value={settings.port ?? ''}
              onChange={(event) =>
                setSettings((current) => ({
                  ...current,
                  port: event.target.value === '' ? null : Number(event.target.value),
                }))
              }
            />
          </label>
          <label className="span-2">
            Benutzer
            <input
              name="user"
              autoComplete="off"
              required
              value={settings.user}
              onChange={(event) =>
                setSettings((current) => ({ ...current, user: event.target.value }))
              }
            />
          </label>
          <label className="span-2">
            Passwort
            <input
              name="password"
              type="password"
              autoComplete="new-password"
              value={password}
              placeholder={settings.passwordSet ? 'Gesetzt, unverändert lassen' : ''}
              onChange={(event) => setPassword(event.target.value)}
            />
          </label>
          <label className="span-2">
            Absenderadresse
            <input
              name="fromAddress"
              type="email"
              value={settings.fromAddress}
              onChange={(event) =>
                setSettings((current) => ({ ...current, fromAddress: event.target.value }))
              }
            />
          </label>
          <label className="span-2">
            Absendername
            <input
              name="fromName"
              value={settings.fromName}
              onChange={(event) =>
                setSettings((current) => ({ ...current, fromName: event.target.value }))
              }
            />
          </label>
          <SwitchField
            checked={settings.secure}
            disabled={!ready}
            label="TLS"
            onChange={onSecure}
          />
        </div>
        <div className="form-actions">
          <button type="submit" className="button" disabled={saving || !ready}>
            {saving ? 'Speichert …' : 'Speichern'}
          </button>
        </div>
      </form>
    </section>
  );
}
