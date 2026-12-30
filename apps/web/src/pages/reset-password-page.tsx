import { useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router';
import { ApiError, api } from '../api';
import { useAuth } from '../auth/auth-context';
import { Button } from '../components/ui/button';
import { FieldLabel, RequiredHint, ValidatedForm } from '../components/validated-form';

export function ResetPasswordPage() {
  const { logout } = useAuth();
  const [params] = useSearchParams();
  const token = params.get('token') ?? '';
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
      await api<void>('/api/auth/password-reset/confirm', {
        method: 'POST',
        body: JSON.stringify({ token, password, passwordRepeat }),
      });
      await logout().catch(() => undefined);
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
    <main className="flex min-h-screen items-center justify-center bg-paper px-4 py-10">
      <ValidatedForm
        className="w-full max-w-md rounded-lg border border-line bg-card p-8 shadow-sm"
        onSubmit={onSubmit}
      >
        <h1 className="text-2xl font-semibold">Neues Passwort</h1>
        {done ? (
          <p className="mt-4 text-sm leading-6">
            Das Passwort ist geändert. Sie können sich anmelden.
          </p>
        ) : (
          <>
            <p className="mt-2 text-sm leading-6 text-muted">
              Der Link gilt 15 Minuten und nur einmal.
            </p>
            {token.length === 0 ? (
              <p className="mt-4 text-sm text-danger-text">
                Der Link ist ungültig oder abgelaufen.
              </p>
            ) : null}
            {error ? <p className="mt-4 text-sm text-danger-text">{error}</p> : null}
            <div data-field="">
              <label className="mt-6 block text-sm font-semibold" htmlFor="password">
                <FieldLabel>Neues Passwort</FieldLabel>
              </label>
              <input
                id="password"
                name="password"
                type="password"
                autoComplete="new-password"
                required
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                className="mt-1 w-full rounded-md border border-input-line bg-input text-on-input px-3 py-1"
              />
            </div>
            <div data-field="">
              <label className="mt-4 block text-sm font-semibold" htmlFor="passwordRepeat">
                <FieldLabel>Passwort wiederholen</FieldLabel>
              </label>
              <input
                id="passwordRepeat"
                name="passwordRepeat"
                type="password"
                autoComplete="new-password"
                required
                value={passwordRepeat}
                onChange={(event) => setPasswordRepeat(event.target.value)}
                className="mt-1 w-full rounded-md border border-input-line bg-input text-on-input px-3 py-1"
              />
            </div>
            <RequiredHint />
            <Button className="mt-6 w-full" type="submit" disabled={pending || token.length === 0}>
              {pending ? 'Wird gespeichert …' : 'Passwort setzen'}
            </Button>
          </>
        )}
        <p className="mt-4 text-center text-sm">
          <Link className="font-semibold text-accent-text" to="/login">
            Zur Anmeldung
          </Link>
        </p>
      </ValidatedForm>
    </main>
  );
}
