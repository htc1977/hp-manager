import { useEffect, useState } from 'react';
import type { PortalAccountStatus } from '@hp/shared';
import { ApiError, api } from '../api';
import { useConfirm } from '../components/confirm-dialog';
import { formatGermanTimestamp } from './format';

export function PatientPortalAccess({ patientId }: { patientId: number }) {
  const confirm = useConfirm();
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
    if (status?.state === 'invited') {
      const accepted = await confirm({
        title: 'Einladung erneut senden?',
        description: `Der bisherige Link an ${status.email} wird ungültig. Der Patient erhält eine neue Mail.`,
        confirmLabel: 'Erneut senden',
      });
      if (!accepted) return;
    }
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
    <section className="panel stack">
      <h2>Patientenportal</h2>
      {error ? <p className="banner error">{error}</p> : null}
      {notice ? <p className="banner note">{notice}</p> : null}
      <p className="muted">{labelOf(status)}</p>
      {status?.invitedAt ? (
        <p className="muted">
          Einladung an {status.email} am {formatGermanTimestamp(status.invitedAt)}
          {status.inviteExpiresAt
            ? `, Link gültig bis ${formatGermanTimestamp(status.inviteExpiresAt)}`
            : ''}
          .
        </p>
      ) : null}
      {status?.anamnesisLinkSent ? (
        <p className="muted">
          Ein Anamnese-Link ist ein einmaliger Zugang zum Ausfüllen und richtet kein Portal-Konto
          ein.
        </p>
      ) : null}
      {status?.state === 'active' ? null : (
        <div className="form-actions">
          <button
            type="button"
            className={status?.state === 'invited' ? 'button ghost' : 'button'}
            disabled={pending || !status}
            onClick={() => void invite()}
          >
            {pending
              ? 'Wird gesendet …'
              : status?.state === 'invited'
                ? 'Einladung erneut senden'
                : 'Einladung senden'}
          </button>
        </div>
      )}
    </section>
  );
}

function labelOf(status: PortalAccountStatus | null): string {
  if (!status) return 'Portal-Konto wird geladen …';
  if (status.state === 'active') {
    return 'Das Portal-Konto ist eingerichtet. Die Anmeldung erfolgt mit einem Einmalcode.';
  }
  if (status.state === 'invited')
    return 'Die Einladung ist verschickt. Die E-Mail ist noch nicht bestätigt.';
  return 'Noch keine Einladung.';
}
