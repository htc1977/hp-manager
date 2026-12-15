import { useEffect, useState, type FormEvent } from 'react';
import type { PortalPrincipal } from '@hp/shared';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { ApiError, api } from '../api';

const pendingLogins = new Map<string, Promise<PortalPrincipal>>();

function loginOnce(token: string): Promise<PortalPrincipal> {
  const existing = pendingLogins.get(token);
  if (existing) return existing;
  const pending = api<PortalPrincipal>('/api/portal/login', {
    method: 'POST',
    body: JSON.stringify({ token }),
  });
  pendingLogins.set(token, pending);
  return pending;
}

export function PortalLoginPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const token = params.get('token')?.trim() ?? '';
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    if (token.length === 0) return;
    let active = true;
    loginOnce(token)
      .then(() => {
        if (active) navigate('/portal', { replace: true });
      })
      .catch((caught: unknown) => {
        pendingLogins.delete(token);
        if (!active) return;
        setError(
          caught instanceof ApiError ? caught.message : 'Der Link ist ungültig oder abgelaufen.',
        );
      });
    return () => {
      active = false;
    };
  }, [token, navigate]);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError(null);
    try {
      await api<PortalPrincipal>('/api/portal/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });
      navigate('/portal', { replace: true });
    } catch (caught: unknown) {
      setError(caught instanceof ApiError ? caught.message : 'Anmeldung fehlgeschlagen.');
    } finally {
      setPending(false);
    }
  }

  return (
    <main className="portal-shell">
      <section className="page">
        <p className="crumb">Praxis</p>
        <h1>Patientenportal</h1>
        {token.length > 0 ? (
          error ? (
            <p className="banner error">{error}</p>
          ) : (
            <p>Anmeldung läuft …</p>
          )
        ) : (
          <form className="portal-form" onSubmit={onSubmit}>
            <p className="muted">
              Melden Sie sich mit der E-Mail-Adresse an, an die die Einladung ging.
            </p>
            {error ? <p className="banner error">{error}</p> : null}
            <label htmlFor="email">
              E-Mail-Adresse
              <input
                id="email"
                name="email"
                type="email"
                autoComplete="username"
                required
                value={email}
                onChange={(event) => setEmail(event.target.value)}
              />
            </label>
            <label htmlFor="password">
              Passwort
              <input
                id="password"
                name="password"
                type="password"
                autoComplete="current-password"
                required
                value={password}
                onChange={(event) => setPassword(event.target.value)}
              />
            </label>
            <button className="button" type="submit" disabled={pending}>
              {pending ? 'Wird angemeldet …' : 'Anmelden'}
            </button>
            <p className="portal-links">
              <Link to="/portal/passwort-vergessen">Passwort vergessen</Link>
            </p>
          </form>
        )}
      </section>
    </main>
  );
}
