import { useEffect, useState } from 'react';
import type { PortalPrincipal } from '@hp/shared';
import { useNavigate, useSearchParams } from 'react-router';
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
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (token.length === 0) {
      setError('Der Link ist ungültig oder abgelaufen.');
      return;
    }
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

  return (
    <main className="portal-shell">
      <section className="page">
        <h1>Patientenportal</h1>
        {error ? <p className="banner error">{error}</p> : <p>Anmeldung läuft …</p>}
      </section>
    </main>
  );
}
