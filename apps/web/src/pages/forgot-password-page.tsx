import { PASSWORD_RESET_NOTICE } from '@hp/shared';
import { useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { ApiError, api } from '../api';
import { Button } from '../components/ui/button';
import { FieldLabel, RequiredHint, ValidatedForm } from '../components/validated-form';

export function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError(null);
    try {
      const result = await api<{ message: string }>('/api/auth/password-reset', {
        method: 'POST',
        body: JSON.stringify({ email }),
      });
      setNotice(result.message || PASSWORD_RESET_NOTICE);
    } catch (caught: unknown) {
      setError(caught instanceof ApiError ? caught.message : 'Die Anfrage ist nicht erreichbar.');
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
        <h1 className="text-2xl font-semibold">Passwort vergessen</h1>
        <p className="mt-2 text-sm leading-6 text-muted">
          Geben Sie die E-Mail-Adresse Ihres Kontos ein. Der Link in der Mail gilt 15 Minuten.
        </p>
        {notice ? <p className="mt-6 text-sm leading-6">{notice}</p> : null}
        {error ? <p className="mt-6 text-sm text-danger-text">{error}</p> : null}
        {notice ? null : (
          <>
            <div data-field="">
              <label className="mt-6 block text-sm font-semibold" htmlFor="email">
                <FieldLabel>E-Mail-Adresse</FieldLabel>
              </label>
              <input
                id="email"
                name="email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                className="mt-1 w-full rounded-md border border-input-line bg-input text-on-input px-3 py-1"
              />
            </div>
            <RequiredHint />
            <Button className="mt-6 w-full" type="submit" disabled={pending}>
              {pending ? 'Wird gesendet …' : 'Link senden'}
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
