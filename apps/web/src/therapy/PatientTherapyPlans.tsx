import { useEffect, useState } from 'react';
import type { TherapyPlanListItem } from '@hp/shared';
import { Link } from 'react-router';
import { ApiError, api } from '../api';
import { formatGermanDate } from '../patients/format';

export function PatientTherapyPlans({ patientId }: { patientId: number }) {
  const [items, setItems] = useState<TherapyPlanListItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    api<TherapyPlanListItem[]>(`/api/patients/${patientId}/therapy-plans`, {
      signal: controller.signal,
    })
      .then(setItems)
      .catch((caught: unknown) => {
        if (caught instanceof DOMException && caught.name === 'AbortError') return;
        setItems(null);
        setError(
          caught instanceof ApiError ? caught.message : 'Die Therapiepläne sind nicht erreichbar.',
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [patientId]);

  return (
    <section id="therapieplaene">
      <div className="page-head">
        <h2>Therapiepläne</h2>
        <Link className="button" to={`/patienten/${patientId}/therapieplaene/neu`}>
          Therapieplan anlegen
        </Link>
      </div>
      {error ? <p className="banner error">{error}</p> : null}
      <div className="table-wrap">
        <table className="data">
          <thead>
            <tr>
              <th>Datum</th>
              <th>Titel</th>
              <th>Inhalt</th>
            </tr>
          </thead>
          <tbody>
            {(items ?? []).map((item) => (
              <tr key={item.id}>
                <td>
                  <Link
                    className="row-link"
                    to={`/patienten/${patientId}/therapieplaene/${item.id}`}
                  >
                    {formatGermanDate(item.date)}
                  </Link>
                </td>
                <td>{item.title}</td>
                <td className="excerpt-lines">{item.excerpt}</td>
              </tr>
            ))}
            {!loading && !error && items?.length === 0 ? (
              <tr>
                <td colSpan={3} className="muted">
                  Noch kein Therapieplan.
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
      {loading && !items ? <p className="muted">Therapiepläne werden geladen …</p> : null}
    </section>
  );
}
