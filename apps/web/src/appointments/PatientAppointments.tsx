import { useEffect, useState } from 'react';
import type { AppointmentListResponse } from '@hp/shared';
import { Link } from 'react-router';
import { ApiError, api } from '../api';
import { EmptyState } from '../components/empty-state';
import { StatusPill } from './AppointmentListPage';
import { formatAppointmentRange } from './format';

export function PatientAppointments({ patientId }: { patientId: number }) {
  const [data, setData] = useState<AppointmentListResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    api<AppointmentListResponse>(`/api/appointments?patientId=${patientId}`, {
      signal: controller.signal,
    })
      .then(setData)
      .catch((caught: unknown) => {
        if (caught instanceof DOMException && caught.name === 'AbortError') return;
        setError(
          caught instanceof ApiError ? caught.message : 'Die Termine sind nicht erreichbar.',
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [patientId]);

  return (
    <section>
      <div className="page-head">
        <h2>Kommende Termine</h2>
        <Link className="button" to={`/termine/neu?patientId=${patientId}`}>
          Termin anlegen
        </Link>
      </div>
      {error ? <p className="banner error">{error}</p> : null}
      {loading && !data ? <p>Termine werden geladen …</p> : null}
      {!loading && !error && data?.items.length === 0 ? (
        <EmptyState title="Keine kommenden Termine">
          Für diesen Patienten ist ab heute kein Termin eingetragen.
        </EmptyState>
      ) : null}
      {(data?.items.length ?? 0) > 0 ? (
        <div className="table-wrap">
          <table className="data">
            <thead>
              <tr>
                <th>Zeit</th>
                <th>Titel</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {data?.items.map((item) => (
                <tr key={item.id}>
                  <td>
                    <Link className="row-link" to={`/termine/${item.id}`}>
                      {formatAppointmentRange(item.startsAt, item.endsAt)}
                    </Link>
                  </td>
                  <td>{item.title}</td>
                  <td>
                    <StatusPill status={item.status} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </section>
  );
}
