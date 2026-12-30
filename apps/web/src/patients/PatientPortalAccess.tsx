import { useEffect, useState } from 'react';
import type { PortalAccountStatus } from '@hp/shared';
import { ApiError, api } from '../api';
import { useConfirm } from '../components/confirm-dialog';
import { formatGermanTimestamp } from './format';
import { Panel } from '../components/page-layout';
import { EmptyState } from '../components/empty-state';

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
    <Panel title="Patientenportal">
      {error ? <p className="banner error">{error}</p> : null}
      {notice ? <p className="banner note">{notice}</p> : null}
      {labelOf(status) ? (
        <p className="muted">{labelOf(status)}</p>
      ) : (
        <EmptyState title="Noch keine Einladung">
          Mit einer Einladung per E-Mail erhält der Patient Zugang zum Portal.
        </EmptyState>
      )}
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
    </Panel>
  );
}

function labelOf(status: PortalAccountStatus | null): string | null {
  if (!status) return 'Portal-Konto wird geladen …';
  if (status.state === 'active') {
    return 'Das Portal-Konto ist eingerichtet. Die Anmeldung erfolgt mit einem Einmalcode.';
  }
  if (status.state === 'invited')
    return 'Die Einladung ist verschickt. Die E-Mail ist noch nicht bestätigt.';
  return null;
}
