import { useEffect, useState } from 'react';
import {
  DOCUMENT_TEMPLATE_KINDS,
  documentTemplateKindLabel,
  type DocumentTemplateKind,
  type DocumentTemplateListItem,
} from '@hp/shared';
import { Link } from 'react-router';
import { ApiError, api } from '../api';
import { TemplateActiveSwitch } from './TemplateActiveSwitch';

const filters: Array<{ key: '' | DocumentTemplateKind; label: string }> = [
  { key: '', label: 'Alle' },
  ...DOCUMENT_TEMPLATE_KINDS.map((item) => ({ key: item.key, label: item.label })),
];

export function TemplateListPage() {
  const [items, setItems] = useState<DocumentTemplateListItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [kind, setKind] = useState<'' | DocumentTemplateKind>('');

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    api<DocumentTemplateListItem[]>('/api/admin/document-templates', {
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

  const visible = (items ?? []).filter((item) => kind === '' || item.kind === kind);

  function onActive(id: number, active: boolean) {
    setItems(
      (current) => current?.map((item) => (item.id === id ? { ...item, active } : item)) ?? current,
    );
  }

  return (
    <section className="page">
      <header className="page-head">
        <div>
          <h1>Vorlagen</h1>
          <p className="muted">Briefe, Atteste, Einverständnisse und Rezepte.</p>
        </div>
        <Link className="button" to="/administration/vorlagen/neu">
          Vorlage anlegen
        </Link>
      </header>
      {error ? <p className="banner error">{error}</p> : null}
      <div className="choice-row">
        {filters.map((filter) => (
          <button
            key={filter.key || 'alle'}
            type="button"
            className={kind === filter.key ? 'button' : 'button ghost'}
            onClick={() => setKind(filter.key)}
          >
            {filter.label}
          </button>
        ))}
      </div>
      <div className="table-wrap">
        <table className="data">
          <thead>
            <tr>
              <th>Name</th>
              <th>Art</th>
              <th>Aktiv</th>
            </tr>
          </thead>
          <tbody>
            {visible.map((item) => (
              <tr key={item.id}>
                <td>
                  <Link className="row-link" to={`/administration/vorlagen/${item.id}`}>
                    {item.name}
                  </Link>
                </td>
                <td>{documentTemplateKindLabel(item.kind)}</td>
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
            {!loading && !error && items && visible.length === 0 ? (
              <tr>
                <td colSpan={3}>Keine Vorlagen.</td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
    </section>
  );
}
