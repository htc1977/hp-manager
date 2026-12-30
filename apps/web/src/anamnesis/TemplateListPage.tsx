import { useEffect, useState } from 'react';
import type { AnamnesisTemplateListItem } from '@hp/shared';
import { Link } from 'react-router';
import { ApiError, api } from '../api';
import { EmptyState } from '../components/empty-state';
import { ListLoading } from '../components/list-controls';
import { TemplateActiveSwitch } from './TemplateActiveSwitch';

export function TemplateListPage() {
  const [items, setItems] = useState<AnamnesisTemplateListItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    api<AnamnesisTemplateListItem[]>('/api/admin/anamnesis-templates', {
      signal: controller.signal,
    })
      .then(setItems)
      .catch((caught: unknown) => {
        if (caught instanceof DOMException && caught.name === 'AbortError') return;
        setItems(null);
        setError(
          caught instanceof ApiError ? caught.message : 'Die Vorlagen sind nicht erreichbar.',
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, []);

  function onActive(id: number, active: boolean) {
    setItems(
      (current) => current?.map((item) => (item.id === id ? { ...item, active } : item)) ?? current,
    );
  }

  const empty = !error && items?.length === 0;

  return (
    <section className="page">
      <header className="page-head">
        <div>
          <h1>Anamnese-Vorlagen</h1>
          <p className="muted">Felder für Bögen, die danach bei Patienten ausgefüllt werden.</p>
        </div>
        {empty ? null : (
          <Link className="button" to="/administration/anamnese-vorlagen/neu">
            Vorlage anlegen
          </Link>
        )}
      </header>
      {error ? <p className="banner error">{error}</p> : null}
      {loading && !items ? <ListLoading>Vorlagen werden geladen …</ListLoading> : null}
      {empty ? (
        <EmptyState
          title="Noch keine Anamnese-Vorlage"
          actions={
            <Link className="button" to="/administration/anamnese-vorlagen/neu">
              Vorlage anlegen
            </Link>
          }
        >
          Eine Vorlage legt die Fragen eines Anamnese-Bogens fest, der danach bei Patienten
          ausgefüllt wird.
        </EmptyState>
      ) : null}
      {items && items.length > 0 ? (
        <div className="table-wrap">
          <table className="data">
            <thead>
              <tr>
                <th>Name</th>
                <th>Felder</th>
                <th>Aktiv</th>
              </tr>
            </thead>
            <tbody>
              {(items ?? []).map((item) => (
                <tr key={item.id}>
                  <td>
                    <Link className="row-link" to={`/administration/anamnese-vorlagen/${item.id}`}>
                      {item.name}
                    </Link>
                  </td>
                  <td>{item.fieldCount}</td>
                  <td>
                    <TemplateActiveSwitch
                      id={item.id}
                      name={item.name}
                      active={item.active}
                      onChanged={(active) => onActive(item.id, active)}
                      onError={setError}
                    />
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
