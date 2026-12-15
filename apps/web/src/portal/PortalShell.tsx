import { useEffect, useState } from 'react';
import type { PortalPrincipal } from '@hp/shared';
import { Navigate, Outlet, useLocation, useNavigate } from 'react-router';
import { ApiError, api } from '../api';

export function PortalShell() {
  const [principal, setPrincipal] = useState<PortalPrincipal | null>(null);
  const [status, setStatus] = useState<'loading' | 'in' | 'out'>('loading');

  useEffect(() => {
    const controller = new AbortController();
    api<PortalPrincipal>('/api/portal/me', { signal: controller.signal })
      .then((row) => {
        setPrincipal(row);
        setStatus('in');
      })
      .catch((caught: unknown) => {
        if (caught instanceof DOMException && caught.name === 'AbortError') return;
        setStatus('out');
      });
    return () => controller.abort();
  }, []);

  if (status === 'loading') {
    return (
      <main className="portal-shell">
        <p>Anmeldung wird geprüft …</p>
      </main>
    );
  }
  if (status === 'out' || !principal) {
    return <Navigate to="/portal/anmelden" replace />;
  }

  return (
    <main className="portal-shell">
      <div className="page">
        <header className="page-head">
          <div>
            <p className="crumb">Patientenportal</p>
            <h1>{principal.name}</h1>
          </div>
          <button type="button" className="button ghost" onClick={() => void logout()}>
            Abmelden
          </button>
        </header>
        <PortalNav />
        <Outlet />
      </div>
    </main>
  );
}

const areas = [
  ['termine', 'Termine'],
  ['rechnungen', 'Rechnungen'],
  ['dokumente', 'Dokumente'],
  ['anamnesen', 'Anamnesen'],
] as const;

function PortalNav() {
  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    if (location.pathname !== '/portal' || location.hash.length < 2) return;
    document.getElementById(location.hash.slice(1))?.scrollIntoView({ block: 'start' });
  }, [location.pathname, location.hash]);

  function open(id: string) {
    if (location.pathname === '/portal') {
      document.getElementById(id)?.scrollIntoView({ block: 'start' });
      window.history.replaceState(null, '', `/portal#${id}`);
      return;
    }
    navigate(`/portal#${id}`);
  }

  return (
    <nav className="portal-nav" aria-label="Bereiche">
      {areas.map(([id, label]) => (
        <a
          key={id}
          href={`/portal#${id}`}
          onClick={(event) => {
            event.preventDefault();
            open(id);
          }}
        >
          {label}
        </a>
      ))}
    </nav>
  );
}

async function logout(): Promise<void> {
  try {
    await api('/api/portal/logout', { method: 'POST' });
  } catch (caught: unknown) {
    if (!(caught instanceof ApiError)) return;
  }
  window.location.assign('/portal/anmelden');
}
