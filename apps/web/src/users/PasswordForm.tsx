import { useState, type FormEvent } from 'react';
import { ApiError, api } from '../api';
import { FieldLabel, ValidatedForm } from '../components/validated-form';

export function PasswordForm({ onSaved, onCancel }: { onSaved: () => void; onCancel: () => void }) {
  const [currentPassword, setCurrentPassword] = useState('');
  const [password, setPassword] = useState('');
  const [passwordRepeat, setPasswordRepeat] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await api<void>('/api/auth/password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword, password, passwordRepeat }),
      });
      onSaved();
    } catch (caught: unknown) {
      setError(
        caught instanceof ApiError ? caught.message : 'Das Passwort konnte nicht geändert werden.',
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <ValidatedForm className="stack" onSubmit={onSubmit}>
      {error ? <p className="banner error">{error}</p> : null}
      <div className="form-grid flat">
        <label className="span-2">
          <FieldLabel>Bisheriges Passwort</FieldLabel>
          <input
            name="currentPassword"
            type="password"
            autoComplete="current-password"
            required
            value={currentPassword}
            onChange={(event) => setCurrentPassword(event.target.value)}
          />
        </label>
        <label className="span-2">
          <FieldLabel>Neues Passwort</FieldLabel>
          <input
            name="password"
            type="password"
            autoComplete="new-password"
            required
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
        </label>
        <label className="span-2">
          <FieldLabel>Neues Passwort wiederholen</FieldLabel>
          <input
            name="passwordRepeat"
            type="password"
            autoComplete="new-password"
            required
            value={passwordRepeat}
            onChange={(event) => setPasswordRepeat(event.target.value)}
          />
        </label>
      </div>
      <div className="form-actions">
        <button type="button" className="button ghost" onClick={onCancel} disabled={saving}>
          Abbrechen
        </button>
        <button type="submit" className="button" disabled={saving}>
          {saving ? 'Speichert …' : 'Passwort ändern'}
        </button>
      </div>
    </ValidatedForm>
  );
}
