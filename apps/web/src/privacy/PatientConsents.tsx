import { useEffect, useState, type FormEvent } from 'react';
import { consentDecisionLabel, CONSENT_DECISIONS, type ConsentRecord } from '@hp/shared';
import { ApiError, api } from '../api';
import { formatGermanTimestamp } from '../patients/format';

export function PatientConsents({ patientId, locked }: { patientId: number; locked: boolean }) {
  const [rows, setRows] = useState<ConsentRecord[]>([]);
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
      setRows((current) => [saved, ...current]);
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

  return (
    <section>
      <h2>Einwilligungen</h2>
      {error ? <p className="banner error">{error}</p> : null}
      {locked ? (
        <p className="muted">
          Solange eine Löschung vorgemerkt ist, kommt keine neue Einwilligung dazu.
        </p>
      ) : (
        <form className="panel" onSubmit={onSubmit}>
          <div className="form-grid flat">
            <label>
              Betreff
              <input
                name="subject"
                required
                maxLength={200}
                value={subject}
                onChange={(event) => setSubject(event.target.value)}
              />
            </label>
            <label>
              Version
              <input
                name="version"
                required
                maxLength={40}
                value={version}
                onChange={(event) => setVersion(event.target.value)}
              />
            </label>
            <label>
              Entscheidung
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
        </form>
      )}
      {rows.length === 0 ? (
        <p className="muted">Noch keine Einwilligung.</p>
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
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
