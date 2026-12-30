import { canErasePatients, type PatientDeletion } from '@hp/shared';
import { ApiError, api } from '../api';
import { useAuth } from '../auth/auth-context';
import { useConfirm } from '../components/confirm-dialog';
import { DangerAction } from '../components/danger-action';
import { formatGermanDate, formatGermanTimestamp } from '../patients/format';
import { Panel } from '../components/page-layout';

export function PatientDeletionPanel({
  patientId,
  patientName,
  deletion,
  onChanged,
  onError,
  noticeOnly = false,
}: {
  patientId: number;
  patientName: string;
  deletion: PatientDeletion | null;
  onChanged: () => void;
  onError: (message: string) => void;
  noticeOnly?: boolean;
}) {
  const { user } = useAuth();
  const confirm = useConfirm();
  const canErase = user ? canErasePatients(user.role) : false;
  if (!deletion && !canErase) return null;

  async function request() {
    try {
      await api(`/api/patients/${patientId}/deletion`, { method: 'POST' });
      onChanged();
    } catch (caught: unknown) {
      onError(caught instanceof ApiError ? caught.message : 'Die Löschung wurde nicht vorgemerkt.');
    }
  }

  async function revoke() {
    const accepted = await confirm({
      title: 'Vormerkung aufheben?',
      description: `${patientName} bleibt inaktiv und kann wieder aktiviert werden.`,
      confirmLabel: 'Aufheben',
    });
    if (!accepted) return;
    try {
      await api(`/api/patients/${patientId}/deletion`, { method: 'DELETE' });
      onChanged();
    } catch (caught: unknown) {
      onError(
        caught instanceof ApiError ? caught.message : 'Die Vormerkung wurde nicht aufgehoben.',
      );
    }
  }

  if (!deletion) {
    if (noticeOnly) return null;
    return (
      <Panel title="Löschung" className="danger-zone">
        <p>
          Mit der Vormerkung wird der Patient inaktiv und die Akte gesperrt. Die Daten bleiben bis
          zum Ende der Aufbewahrungsfrist lesbar und werden danach endgültig gelöscht. Bis dahin
          lässt sich die Vormerkung aufheben.
        </p>
        <div className="form-actions">
          <DangerAction
            label="Löschung vormerken"
            filled
            confirm={{
              title: 'Löschung vormerken?',
              description: `${patientName} wird inaktiv. Die Daten bleiben bis zum Fristende lesbar und werden danach vom Löschlauf gelöscht.`,
              confirmLabel: 'Vormerken',
            }}
            onConfirm={request}
          />
        </div>
      </Panel>
    );
  }

  if (!noticeOnly) return null;

  return (
    <div className="banner note">
      <p>
        Löschung vorgemerkt bis {formatGermanDate(deletion.purgeAfter)}. Vorgemerkt am{' '}
        {formatGermanTimestamp(deletion.requestedAt)} von {deletion.requestedBy}. Die Daten bleiben
        bis zum Löschlauf lesbar.
      </p>
      {canErase ? (
        <button type="button" className="button ghost" onClick={revoke}>
          Vormerkung aufheben
        </button>
      ) : null}
    </div>
  );
}
