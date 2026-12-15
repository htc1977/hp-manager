import { useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router';
import { ApiError, api } from '../api';

export function PortalResetPage() {
  const [params] = useSearchParams();
  const token = params.get('token')?.trim() ?? '';
  const [password, setPassword] = useState('');
  const [passwordRepeat, setPasswordRepeat] = useState('');
  const [pending, setPending] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError(null);
    try {
      await api('/api/portal/password-reset/confirm', {
        method: 'POST',
        body: JSON.stringify({ token, password, passwordRepeat }),
      });
      setDone(true);
    } catch (caught: unknown) {
      setError(
        caught instanceof ApiError ? caught.message : 'Das Passwort konnte nicht gesetzt werden.',
      );
    } finally {
      setPending(false);
    }
  }

  return (
    <main className="portal-shell">
      <section className="page">
        <h1>Neues Passwort</h1>
        {done ? (
          <>
            <p>Das Passwort ist geändert. Sie können sich anmelden.</p>
            <p className="portal-links">
              <Link className="button" to="/portal/anmelden">
                Zur Anmeldung
              </Link>
            </p>
          </>
        ) : (
          <form className="portal-form" onSubmit={onSubmit}>
            <p className="muted">Der Link gilt 15 Minuten und nur einmal.</p>
            {token.length === 0 ? (
              <p className="banner error">Der Link ist ungültig oder abgelaufen.</p>
            ) : null}
            {error ? <p className="banner error">{error}</p> : null}
            <label htmlFor="password">
              Neues Passwort
              <input
                id="password"
                name="password"
                type="password"
                autoComplete="new-password"
                required
                value={password}
                onChange={(event) => setPassword(event.target.value)}
              />
            </label>
            <label htmlFor="passwordRepeat">
              Passwort wiederholen
              <input
                id="passwordRepeat"
                name="passwordRepeat"
                type="password"
                autoComplete="new-password"
                required
                value={passwordRepeat}
                onChange={(event) => setPasswordRepeat(event.target.value)}
              />
            </label>
            <button className="button" type="submit" disabled={pending || token.length === 0}>
              {pending ? 'Wird gespeichert …' : 'Passwort speichern'}
            </button>
          </form>
        )}
      </section>
    </main>
  );
}
