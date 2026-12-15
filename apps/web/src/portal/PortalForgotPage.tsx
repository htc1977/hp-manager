import { PASSWORD_RESET_NOTICE } from '@hp/shared';
import { useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { ApiError, api } from '../api';

export function PortalForgotPage() {
  const [email, setEmail] = useState('');
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError(null);
    try {
      const result = await api<{ message: string }>('/api/portal/password-reset', {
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
    <main className="portal-shell">
      <section className="page">
        <h1>Passwort vergessen</h1>
        {notice ? (
          <p>{notice}</p>
        ) : (
          <form className="portal-form" onSubmit={onSubmit}>
            <p className="muted">
              Geben Sie die E-Mail-Adresse Ihres Portal-Kontos ein. Der Link gilt 15 Minuten.
            </p>
            {error ? <p className="banner error">{error}</p> : null}
            <label htmlFor="email">
              E-Mail-Adresse
              <input
                id="email"
                name="email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(event) => setEmail(event.target.value)}
              />
            </label>
            <button className="button" type="submit" disabled={pending}>
              {pending ? 'Wird gesendet …' : 'Link senden'}
            </button>
          </form>
        )}
        <p className="portal-links">
          <Link to="/portal/anmelden">Zur Anmeldung</Link>
        </p>
      </section>
    </main>
  );
}
