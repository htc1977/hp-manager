import { useEffect, useState, type FormEvent } from 'react';
import {
  canDeleteConsents,
  consentDecisionLabel,
  CONSENT_DECISIONS,
  type ConsentRecord,
} from '@hp/shared';
import { ApiError, api } from '../api';
import { EmptyState } from '../components/empty-state';
import { useAuth } from '../auth/auth-context';
import { DangerAction } from '../components/danger-action';
import { formatGermanTimestamp } from '../patients/format';
import { FieldLabel, ValidatedForm } from '../components/validated-form';

export function PatientConsents({ patientId, locked }: { patientId: number; locked: boolean }) {
  const { user } = useAuth();
  const canDelete = user ? canDeleteConsents(user.role) : false;
  const [rows, setRows] = useState<ConsentRecord[] | null>(null);
  const [subject, setSubject] = useState('');
  const [version, setVersion] = useState('');
  const [decision, setDecision] = useState('granted');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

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
      setSubject('');
      setVersion('');
      setDecision('granted');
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
    <section className="panel stack">
      <h2>Einwilligungen</h2>
      {error ? <p className="banner error">{error}</p> : null}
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
          <div className="form-actions">
            <button type="submit" className="button" disabled={saving}>
              {saving ? 'Speichert …' : 'Einwilligung erfassen'}
            </button>
          </div>
        </ValidatedForm>
      )}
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
        <div className="table-wrap">
          <table className="data">
            <thead>
              <tr>
                <th>Betreff</th>
                <th>Version</th>
                <th>Entscheidung</th>
                <th>Zeitpunkt</th>
                <th>Akteur</th>
                {canDelete && !locked ? <th className="actions">Aktionen</th> : null}
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id}>
                  <td>{row.subject}</td>
                  <td>{row.version}</td>
                  <td>{consentDecisionLabel(row.decision)}</td>
                  <td>{formatGermanTimestamp(row.recordedAt)}</td>
                  <td>{row.actor}</td>
                  {canDelete && !locked ? (
                    <td className="actions">
                      <div className="row-actions">
                        <DangerAction
                          kind="delete"
                          iconFor={row.subject}
                          confirm={{
                            title: 'Einwilligung löschen?',
                            description: `Die Einwilligung „${row.subject}“ (Version ${row.version}) wird endgültig aus der Akte gelöscht.`,
                          }}
                          onConfirm={() => remove(row)}
                        />
                      </div>
                    </td>
                  ) : null}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
