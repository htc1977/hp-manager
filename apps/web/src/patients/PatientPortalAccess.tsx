import { useEffect, useState } from 'react';
import type { PortalAccountStatus } from '@hp/shared';
import { ApiError, api } from '../api';

export function PatientPortalAccess({ patientId }: { patientId: number }) {
  const [status, setStatus] = useState<PortalAccountStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    api<PortalAccountStatus>(`/api/patients/${patientId}/portal-account`, {
      signal: controller.signal,
    })
      .then(setStatus)
      .catch((caught: unknown) => {
        if (caught instanceof DOMException && caught.name === 'AbortError') return;
        setError(
          caught instanceof ApiError ? caught.message : 'Das Portal-Konto ist nicht erreichbar.',
        );
      });
    return () => controller.abort();
  }, [patientId]);

  async function invite() {
    setPending(true);
    setError(null);
    setNotice(null);
    try {
      const next = await api<PortalAccountStatus>(`/api/patients/${patientId}/portal-invite`, {
        method: 'POST',
      });
      setStatus(next);
      setNotice('Die Einladung ist unterwegs.');
    } catch (caught: unknown) {
      setError(
        caught instanceof ApiError ? caught.message : 'Die Einladung wurde nicht versendet.',
      );
    } finally {
      setPending(false);
    }
  }

  return (
    <section>
      <h2>Patientenportal</h2>
      {error ? <p className="banner error">{error}</p> : null}
      {notice ? <p className="banner note">{notice}</p> : null}
      <p className="muted">{labelOf(status?.state)}</p>
      {status?.state === 'active' ? null : (
        <button
          type="button"
          className="button"
          disabled={pending || !status}
          onClick={() => void invite()}
        >
          {pending ? 'Wird gesendet …' : 'Einladung senden'}
        </button>
      )}
    </section>
  );
}

function labelOf(state: PortalAccountStatus['state'] | undefined): string {
  if (state === 'active') {
    return 'Das Portal-Konto ist eingerichtet. Die Anmeldung erfolgt mit einem Einmalcode.';
  }
  if (state === 'invited')
    return 'Die Einladung ist verschickt. Die E-Mail ist noch nicht bestätigt.';
  if (state === 'none') return 'Noch keine Einladung.';
  return 'Portal-Konto wird geladen …';
}
