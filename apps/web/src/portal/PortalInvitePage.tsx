import { useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router';
import { ApiError, api } from '../api';
import { PORTAL_LOGIN_EMAIL_KEY, PortalChrome, PortalInvalidLink } from './PortalChrome';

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
      const result = await api<{ email: string }>('/api/portal/confirm', {
        method: 'POST',
        body: JSON.stringify({ token }),
      });
      if (result.email.trim()) sessionStorage.setItem(PORTAL_LOGIN_EMAIL_KEY, result.email.trim());
      setDone(true);
    } catch (caught: unknown) {
      setError(
        caught instanceof ApiError ? caught.message : 'Die E-Mail konnte nicht bestätigt werden.',
      );
    } finally {
      setPending(false);
    }
  }

  const invalid = token.length === 0 || Boolean(error);

  return (
    <PortalChrome card>
      <section className="portal-auth-card">
        <h1>{done ? 'E-Mail-Adresse bestätigt' : 'E-Mail bestätigen'}</h1>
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
        ) : invalid && token.length === 0 ? (
          <PortalInvalidLink />
        ) : (
          <form className="portal-form" onSubmit={onSubmit}>
            <p className="muted">
              Der Link gilt sieben Tage und nur einmal. Danach melden Sie sich mit einem Code an.
            </p>
            {error ? <PortalInvalidLink /> : null}
            {error ? null : (
              <button className="button" type="submit" disabled={pending || token.length === 0}>
                {pending ? 'Wird bestätigt …' : 'E-Mail bestätigen'}
              </button>
            )}
          </form>
        )}
      </section>
    </PortalChrome>
  );
}
