import { useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router';
import { ApiError, api } from '../api';

export function PortalInvitePage() {
  const [params] = useSearchParams();
  const token = params.get('token')?.trim() ?? '';
  const [pending, setPending] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError(null);
    try {
      await api('/api/portal/confirm', {
        method: 'POST',
        body: JSON.stringify({ token }),
      });
      setDone(true);
    } catch (caught: unknown) {
      setError(
        caught instanceof ApiError ? caught.message : 'Die E-Mail konnte nicht bestätigt werden.',
      );
    } finally {
      setPending(false);
    }
  }

  return (
    <main className="portal-shell">
      <section className="page">
        <h1>E-Mail bestätigen</h1>
        {done ? (
          <>
            <p>
              Die E-Mail-Adresse ist bestätigt. Die Anmeldung erfolgt mit einem Code an diese
              Adresse.
            </p>
            <p className="portal-links">
              <Link className="button" to="/portal/anmelden">
                Zur Anmeldung
              </Link>
            </p>
          </>
        ) : (
          <form className="portal-form" onSubmit={onSubmit}>
            <p className="muted">
              Der Link gilt sieben Tage und nur einmal. Danach melden Sie sich mit einem Code an.
            </p>
            {token.length === 0 ? (
              <p className="banner error">Der Link ist ungültig oder abgelaufen.</p>
            ) : null}
            {error ? <p className="banner error">{error}</p> : null}
            <button className="button" type="submit" disabled={pending || token.length === 0}>
              {pending ? 'Wird bestätigt …' : 'E-Mail bestätigen'}
            </button>
          </form>
        )}
      </section>
    </main>
  );
}
