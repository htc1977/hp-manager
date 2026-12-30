import { useEffect, useState, type FormEvent } from 'react';
import {
  canDeleteConsents,
  consentDecisionLabel,
  CONSENT_DECISIONS,
  type ConsentRecord,
} from '@hp/shared';
import { toast } from 'sonner';
import { ApiError, api } from '../api';
import { useFormGuard } from '../components/unsaved-changes';
import { EmptyState } from '../components/empty-state';
import { useAuth } from '../auth/auth-context';
import { DangerAction } from '../components/danger-action';
import { formatGermanTimestamp } from '../patients/format';
import { FieldLabel, ValidatedForm } from '../components/validated-form';
import { CreateAction, FormActions, ListTable, Panel, RowActions } from '../components/page-layout';
import { CREATE_LABELS } from '../components/labels';

export function PatientConsents({ patientId, locked }: { patientId: number; locked: boolean }) {
  const { user } = useAuth();
  const canDelete = user ? canDeleteConsents(user.role) : false;
  const [rows, setRows] = useState<ConsentRecord[] | null>(null);
  const [subject, setSubject] = useState('');
  const [version, setVersion] = useState('');
  const [decision, setDecision] = useState('granted');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const guard = useFormGuard({ subject, version, decision }, (saved) => {
    setSubject(saved.subject);
    setVersion(saved.version);
    setDecision(saved.decision);
  });

  useEffect(() => {
    const controller = new AbortController();
    api<ConsentRecord[]>(`/api/patients/${patientId}/consents`, { signal: controller.signal })
      .then(setRows)
      .catch((caught: unknown) => {
        if (caught instanceof DOMException && caught.name === 'AbortError') return;
        setError(
          caught instanceof ApiError ? caught.message : 'Die Einwilligungen sind nicht erreichbar.',
        );
      });
    return () => controller.abort();
  }, [patientId]);

  function clear() {
    setSubject('');
    setVersion('');
    setDecision('granted');
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const saved = await api<ConsentRecord>(`/api/patients/${patientId}/consents`, {
        method: 'POST',
        body: JSON.stringify({ subject, version, decision }),
      });
      setRows((current) => [saved, ...(current ?? [])]);
      clear();
      toast.success('Einwilligung erfasst.');
    } catch (caught: unknown) {
      setError(
        caught instanceof ApiError ? caught.message : 'Die Einwilligung wurde nicht gespeichert.',
      );
    } finally {
      setSaving(false);
    }
  }

  async function remove(row: ConsentRecord) {
    setError(null);
    try {
      await api(`/api/patients/${patientId}/consents/${row.id}`, { method: 'DELETE' });
      setRows((current) => (current ?? []).filter((item) => item.id !== row.id));
    } catch (caught: unknown) {
      setError(
        caught instanceof ApiError ? caught.message : 'Die Einwilligung wurde nicht gelöscht.',
      );
    }
  }

  return (
    <>
      <Panel
        title="Einwilligungen"
        actions={locked ? null : <CreateAction kind="consent" jumpTo="consent-create" />}
      >
        {error ? <p className="banner error">{error}</p> : null}
        {rows === null ? (
          error ? null : (
            <p className="muted">Einwilligungen werden geladen …</p>
          )
        ) : rows.length === 0 ? (
          <EmptyState title="Noch keine Einwilligung">
            Erfasste Einwilligungen und Widerrufe dieses Patienten stehen hier mit Version und
            Zeitpunkt.
          </EmptyState>
        ) : (
          <ListTable
            columns={['Betreff', 'Version', 'Entscheidung', 'Zeitpunkt', 'Akteur']}
            actions={canDelete && !locked}
          >
            {rows.map((row) => (
              <tr key={row.id}>
                <td className="card-title">{row.subject}</td>
                <td data-label="Version">{row.version}</td>
                <td data-label="Entscheidung">{consentDecisionLabel(row.decision)}</td>
                <td data-label="Zeitpunkt">{formatGermanTimestamp(row.recordedAt)}</td>
                <td data-label="Akteur">{row.actor}</td>
                {canDelete && !locked ? (
                  <RowActions>
                    <DangerAction
                      kind="delete"
                      iconFor={row.subject}
                      confirm={{
                        title: 'Einwilligung löschen?',
                        description: `Die Einwilligung „${row.subject}“ (Version ${row.version}) wird endgültig aus der Akte gelöscht.`,
                      }}
                      onConfirm={() => remove(row)}
                    />
                  </RowActions>
                ) : null}
              </tr>
            ))}
          </ListTable>
        )}
      </Panel>
      <Panel id="consent-create" title={CREATE_LABELS.consent}>
        {locked ? (
          <p className="muted">
            Solange eine Löschung vorgemerkt ist, kommt keine neue Einwilligung dazu.
          </p>
        ) : (
          <ValidatedForm className="stack" onSubmit={onSubmit}>
            <div className="form-grid flat">
              <label>
                <FieldLabel>Betreff</FieldLabel>
                <input
                  name="subject"
                  required
                  maxLength={200}
                  value={subject}
                  onChange={(event) => setSubject(event.target.value)}
                />
              </label>
              <label>
                <FieldLabel>Version</FieldLabel>
                <input
                  name="version"
                  required
                  maxLength={40}
                  value={version}
                  onChange={(event) => setVersion(event.target.value)}
                />
              </label>
              <label>
                <FieldLabel>Entscheidung</FieldLabel>
                <select
                  name="decision"
                  value={decision}
                  onChange={(event) => setDecision(event.target.value)}
                >
                  {CONSENT_DECISIONS.map((item) => (
                    <option key={item.key} value={item.key}>
                      {item.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <FormActions mode="create" saving={saving} onCancel={() => void guard.cancel(clear)} />
          </ValidatedForm>
        )}
      </Panel>
    </>
  );
}
