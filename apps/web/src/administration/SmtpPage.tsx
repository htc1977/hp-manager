import { useEffect, useState, type FormEvent } from 'react';
import { SMTP_PORTS, type SmtpSettingsView, type SmtpTestResult } from '@hp/shared';
import { toast } from 'sonner';
import { ApiError, api } from '../api';
import { useSavedBaseline } from '../components/unsaved-changes';
import { hasChanged, snapshot } from '../components/unsaved-guard';
import { smtpTestHint } from './smtp-hint';
import { FieldLabel, ValidatedForm } from '../components/validated-form';

type Encryption = 'starttls' | 'tls' | 'none';

const empty: SmtpSettingsView = {
  host: '',
  port: 587,
  secure: false,
  requireTls: true,
  user: '',
  fromAddress: '',
  fromName: '',
  passwordSet: false,
};

export function SmtpPage() {
  const [settings, setSettings] = useState<SmtpSettingsView>(empty);
  const [stored, setStored] = useState<SmtpSettingsView>(empty);
  const [password, setPassword] = useState('');
  const markSaved = useSavedBaseline({ settings, password });
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [ready, setReady] = useState(false);
  const [testing, setTesting] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    api<SmtpSettingsView>('/api/admin/smtp', { signal: controller.signal })
      .then((stored) => {
        setSettings(stored);
        setStored(stored);
        markSaved({ settings: stored, password: '' });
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

  const encryption = encryptionOf(settings);

  function setPort(port: number) {
    setSettings((current) => ({
      ...current,
      port,
      ...tlsOf(port, encryptionForPort(port)),
    }));
  }

  function setEncryption(next: Encryption) {
    const port = next === 'tls' ? 465 : next === 'starttls' ? 587 : 25;
    setSettings((current) => ({ ...current, port, ...tlsOf(port, next) }));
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
          requireTls: settings.requireTls,
          user: settings.user,
          password: password.length > 0 ? password : null,
          fromAddress: settings.fromAddress,
          fromName: settings.fromName,
        }),
      });
      setSettings(saved);
      setStored(saved);
      setPassword('');
      markSaved({ settings: saved, password: '' });
      toast.success('SMTP gespeichert.');
    } catch (caught: unknown) {
      setError(caught instanceof ApiError ? caught.message : 'SMTP wurde nicht gespeichert.');
    } finally {
      setSaving(false);
    }
  }

  async function runTest(path: '/api/admin/smtp/test' | '/api/admin/smtp/test-mail', ok: string) {
    setTesting(true);
    setError(null);
    try {
      await api<SmtpTestResult>(path, { method: 'POST' });
      toast.success(ok);
    } catch (caught: unknown) {
      setError(caught instanceof ApiError ? caught.message : 'Die Prüfung ist fehlgeschlagen.');
    } finally {
      setTesting(false);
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
      <ValidatedForm className="panel" onSubmit={onSubmit}>
        <div className="form-grid flat sized">
          <label className="field-long">
            <FieldLabel>Host</FieldLabel>
            <input
              name="host"
              required
              value={settings.host}
              onChange={(event) =>
                setSettings((current) => ({ ...current, host: event.target.value }))
              }
            />
          </label>
          <label className="field-short">
            <FieldLabel>Port</FieldLabel>
            <select
              name="port"
              value={settings.port ?? 587}
              onChange={(event) => setPort(Number(event.target.value))}
            >
              {SMTP_PORTS.map((port) => (
                <option key={port} value={port}>
                  {port}
                </option>
              ))}
            </select>
          </label>
          <label className="field-medium">
            <FieldLabel>Verschlüsselung</FieldLabel>
            <select
              name="encryption"
              value={encryption}
              onChange={(event) => setEncryption(event.target.value as Encryption)}
            >
              <option value="starttls">STARTTLS</option>
              <option value="tls">SSL/TLS</option>
              <option value="none">Keine Verschlüsselung</option>
            </select>
          </label>
          <label className="field-long">
            <FieldLabel>Benutzer</FieldLabel>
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
          <label className="field-long">
            <FieldLabel>Absenderadresse</FieldLabel>
            <input
              name="fromAddress"
              type="email"
              value={settings.fromAddress}
              onChange={(event) =>
                setSettings((current) => ({ ...current, fromAddress: event.target.value }))
              }
            />
          </label>
          <label className="field-long">
            <FieldLabel>Absendername</FieldLabel>
            <input
              name="fromName"
              value={settings.fromName}
              onChange={(event) =>
                setSettings((current) => ({ ...current, fromName: event.target.value }))
              }
            />
          </label>
        </div>
        <p id="smtp-test-hint" className="field-help">
          {smtpTestHint(stored, hasChanged(settings, snapshot(stored)) || password.length > 0)}
        </p>
        <div className="form-actions">
          <button
            type="button"
            className="button ghost"
            disabled={!ready || testing}
            onClick={() => void runTest('/api/admin/smtp/test', 'Verbindung in Ordnung.')}
          >
            Verbindung prüfen
          </button>
          <button
            type="button"
            className="button ghost"
            disabled={!ready || testing}
            aria-describedby="smtp-test-hint"
            onClick={() => void runTest('/api/admin/smtp/test-mail', 'Testmail gesendet.')}
          >
            Testmail senden
          </button>
          <button type="submit" className="button" disabled={saving || !ready}>
            {saving ? 'Speichert …' : 'Speichern'}
          </button>
        </div>
      </ValidatedForm>
    </section>
  );
}

function encryptionOf(settings: SmtpSettingsView): Encryption {
  if (settings.port === 465) return 'tls';
  if (settings.secure) return 'tls';
  if (settings.requireTls) return 'starttls';
  return 'none';
}

function encryptionForPort(port: number): Encryption {
  if (port === 465) return 'tls';
  return 'starttls';
}

function tlsOf(port: number, encryption: Encryption): { secure: boolean; requireTls: boolean } {
  if (port === 465 || encryption === 'tls') return { secure: true, requireTls: false };
  if (encryption === 'starttls') return { secure: false, requireTls: true };
  return { secure: false, requireTls: false };
}
