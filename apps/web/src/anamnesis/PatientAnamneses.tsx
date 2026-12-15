import { useEffect, useState } from 'react';
import type { AnamnesisListItem } from '@hp/shared';
import { Link } from 'react-router';
import { ApiError, api } from '../api';
import { formatGermanDate } from '../patients/format';

export function PatientAnamneses({ patientId }: { patientId: number }) {
  const [items, setItems] = useState<AnamnesisListItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    api<AnamnesisListItem[]>(`/api/patients/${patientId}/anamneses`, { signal: controller.signal })
      .then(setItems)
      .catch((caught: unknown) => {
        if (caught instanceof DOMException && caught.name === 'AbortError') return;
        setItems(null);
        setError(
          caught instanceof ApiError ? caught.message : 'Die Anamnesen sind nicht erreichbar.',
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [patientId]);

  return (
    <section id="anamnesen">
      <div className="page-head">
        <h2>Anamnesen</h2>
        <Link className="button" to={`/patienten/${patientId}/anamnesen/neu`}>
          Anamnese ausfüllen
        </Link>
      </div>
      {error ? <p className="banner error">{error}</p> : null}
      <div className="table-wrap">
        <table className="data">
          <thead>
            <tr>
              <th>Datum</th>
              <th>Vorlage</th>
              <th>Auszug</th>
            </tr>
          </thead>
          <tbody>
            {(items ?? []).map((item) => (
              <tr key={item.id}>
                <td>
                  <Link className="row-link" to={`/patienten/${patientId}/anamnesen/${item.id}`}>
                    {formatGermanDate(item.date)}
                  </Link>
                </td>
                <td>{item.templateName}</td>
                <td>{item.excerpt || '—'}</td>
              </tr>
            ))}
            {!loading && (items?.length ?? 0) === 0 ? (
              <tr>
                <td colSpan={3} className="muted">
                  Noch keine Anamnese.
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
      {loading && !items ? <p className="muted">Anamnesen werden geladen …</p> : null}
    </section>
  );
}
