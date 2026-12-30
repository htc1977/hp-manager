import { useEffect, useState } from 'react';
import type { AnamnesisTemplateListItem } from '@hp/shared';
import { Link } from 'react-router';
import { ApiError, api } from '../api';
import { EmptyState } from '../components/empty-state';
import { LinkRow, ListLoading } from '../components/list-controls';
import { TemplateActiveSwitch } from './TemplateActiveSwitch';
import {
  CreateAction,
  PageHead,
  ListTable,
  OpenAction,
  Panel,
  RowActions,
} from '../components/page-layout';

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
      <PageHead
        title="Anamnese-Vorlagen"
        subtitle="Felder für Bögen, die danach bei Patienten ausgefüllt werden."
        actions={<CreateAction kind="template" to="/administration/anamnese-vorlagen/neu" />}
      />
      <Panel title="Vorhandene Vorlagen">
        {error ? <p className="banner error">{error}</p> : null}
        {loading && !items ? <ListLoading>Vorlagen werden geladen …</ListLoading> : null}
        {empty ? (
          <EmptyState title="Noch keine Anamnese-Vorlage">
            Eine Vorlage legt die Fragen eines Anamnese-Bogens fest, der danach bei Patienten
            ausgefüllt wird.
          </EmptyState>
        ) : null}
        {items && items.length > 0 ? (
          <ListTable columns={['Name', 'Felder', 'Aktiv']}>
            {(items ?? []).map((item) => (
              <LinkRow key={item.id} to={`/administration/anamnese-vorlagen/${item.id}`}>
                <td className="card-title">
                  <Link className="row-link" to={`/administration/anamnese-vorlagen/${item.id}`}>
                    {item.name}
                  </Link>
                </td>
                <td data-label="Felder">{item.fieldCount}</td>
                <td className="row-control" data-label="Aktiv">
                  <TemplateActiveSwitch
                    id={item.id}
                    name={item.name}
                    active={item.active}
                    onChanged={(active) => onActive(item.id, active)}
                    onError={setError}
                  />
                </td>
                <RowActions>
                  <OpenAction
                    name={item.name}
                    to={`/administration/anamnese-vorlagen/${item.id}`}
                  />
                </RowActions>
              </LinkRow>
            ))}
          </ListTable>
        ) : null}
      </Panel>
    </section>
  );
}
