import { useEffect, useState } from 'react';
import type { SessionListItem } from '@hp/shared';
import { Link } from 'react-router';
import { ApiError, api } from '../api';
import { formatGermanDate } from '../patients/format';
import { SessionBillingSwitch } from './SessionBillingSwitch';
import { formatSessionTiming } from './format';

export function PatientSessions({ patientId }: { patientId: number }) {
  const [items, setItems] = useState<SessionListItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    api<SessionListItem[]>(`/api/patients/${patientId}/sessions`, { signal: controller.signal })
      .then(setItems)
      .catch((caught: unknown) => {
        if (caught instanceof DOMException && caught.name === 'AbortError') return;
        setItems(null);
        setError(
          caught instanceof ApiError ? caught.message : 'Die Sitzungen sind nicht erreichbar.',
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [patientId, reloadKey]);

  return (
    <section id="sitzungen">
      <div className="page-head">
        <h2>Sitzungen</h2>
        <Link className="button" to={`/patienten/${patientId}/sitzungen/neu`}>
          Sitzung anlegen
        </Link>
      </div>
      {error ? <p className="banner error">{error}</p> : null}
      <div className="table-wrap">
        <table className="data">
          <thead>
            <tr>
              <th>Datum</th>
              <th>Zeit</th>
              <th>Inhalt</th>
              <th>Abrechnung</th>
            </tr>
          </thead>
          <tbody>
            {(items ?? []).map((session) => (
              <tr key={session.id}>
                <td>
                  <Link className="row-link" to={`/patienten/${patientId}/sitzungen/${session.id}`}>
                    {formatGermanDate(session.date)}
                  </Link>
                </td>
                <td>{formatSessionTiming(session)}</td>
                <td>{session.excerpt}</td>
                <td>
                  <SessionBillingSwitch
                    id={session.id}
                    billed={session.billingStatus === 'billed'}
                    onChanged={() => setReloadKey((value) => value + 1)}
                    onError={setError}
                  />
                </td>
              </tr>
            ))}
            {!loading && (items?.length ?? 0) === 0 ? (
              <tr>
                <td colSpan={4} className="muted">
                  Noch keine Sitzungen.
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
      {loading && !items ? <p className="muted">Sitzungen werden geladen …</p> : null}
    </section>
  );
}
