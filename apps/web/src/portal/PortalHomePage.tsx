import { useEffect, useState } from 'react';
import type { PortalAnamnesisItem } from '@hp/shared';
import { Link } from 'react-router';
import { ApiError, api } from '../api';
import { formatGermanTimestamp } from '../patients/format';

export function PortalHomePage() {
  const [items, setItems] = useState<PortalAnamnesisItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    api<PortalAnamnesisItem[]>('/api/portal/anamneses', { signal: controller.signal })
      .then(setItems)
      .catch((caught: unknown) => {
        if (caught instanceof DOMException && caught.name === 'AbortError') return;
        setError(
          caught instanceof ApiError ? caught.message : 'Die Anamnesen sind nicht erreichbar.',
        );
      });
    return () => controller.abort();
  }, []);

  return (
    <section>
      <h2>Anamnesen</h2>
      {error ? <p className="banner error">{error}</p> : null}
      {!items && !error ? <p className="muted">Bögen werden geladen …</p> : null}
      <ul className="portal-list">
        {(items ?? []).map((item) => (
          <li key={item.id}>
            <Link to={`/portal/anamnesen/${item.id}`}>
              <strong>{item.templateName}</strong>
              <span className="muted">
                {item.lastVersionAt
                  ? `Zuletzt abgeschlossen ${formatGermanTimestamp(item.lastVersionAt)}`
                  : 'Noch nicht abgeschlossen'}
              </span>
            </Link>
          </li>
        ))}
      </ul>
      {items && items.length === 0 ? (
        <p className="muted">Ihnen ist noch kein Anamnese-Bogen zugewiesen.</p>
      ) : null}
    </section>
  );
}
