import { useEffect, useState } from 'react';
import {
  DOCUMENT_TEMPLATE_KINDS,
  documentTemplateKindLabel,
  type DocumentTemplateKind,
  type DocumentTemplateListItem,
} from '@hp/shared';
import { Link } from 'react-router';
import { ApiError, api } from '../api';
import { EmptyState } from '../components/empty-state';
import { LinkRow, ListLoading } from '../components/list-controls';
import { readChoice } from '../components/list-state';
import { useListParams } from '../components/use-list-params';
import { MailTemplateList } from './MailTemplateList';
import { TemplateActiveSwitch } from './TemplateActiveSwitch';
import {
  ChoiceGroup,
  CreateAction,
  PageHead,
  ListTable,
  OpenAction,
  Panel,
  RowActions,
} from '../components/page-layout';

const filters: Array<{ key: '' | DocumentTemplateKind; label: string }> = [
  { key: '', label: 'Alle' },
  ...DOCUMENT_TEMPLATE_KINDS.map((item) => ({ key: item.key, label: item.label })),
];

const KINDS = filters.map((filter) => filter.key);

export function TemplateListPage() {
  const [items, setItems] = useState<DocumentTemplateListItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const { params, update } = useListParams();
  const kind = readChoice(params, 'kind', KINDS, '');
  const setKind = (next: '' | DocumentTemplateKind) => update({ kind: next });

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

  const empty = !error && items !== null && visible.length === 0;

  function onActive(id: number, active: boolean) {
    setItems(
      (current) => current?.map((item) => (item.id === id ? { ...item, active } : item)) ?? current,
    );
  }

  return (
    <section className="page">
      <PageHead
        title="Vorlagen"
        subtitle="Briefe, Atteste, Einverständnisse, Rezepte und E-Mails."
        actions={<CreateAction kind="template" to="/administration/vorlagen/neu" />}
      />
      <div className="sections">
        <Panel title="Dokumentvorlagen">
          {error ? <p className="banner error">{error}</p> : null}
          <ChoiceGroup label="Art" options={filters} value={kind} onChange={setKind} />
          {loading && !items ? <ListLoading>Vorlagen werden geladen …</ListLoading> : null}
          {empty ? (
            <EmptyState
              title={
                kind
                  ? `Keine Vorlage der Art „${documentTemplateKindLabel(kind)}“`
                  : 'Noch keine Vorlagen'
              }
              actions={
                kind ? (
                  <button type="button" className="button ghost" onClick={() => setKind('')}>
                    Filter zurücksetzen
                  </button>
                ) : null
              }
            >
              Aus aktiven Vorlagen entstehen in der Patientenakte Briefe, Atteste, Einverständnisse
              und Rezepte.
            </EmptyState>
          ) : null}
          {visible.length > 0 ? (
            <ListTable columns={['Name', 'Art', 'Aktiv']}>
              {visible.map((item) => (
                <LinkRow key={item.id} to={`/administration/vorlagen/${item.id}`}>
                  <td className="card-title">
                    <Link className="row-link" to={`/administration/vorlagen/${item.id}`}>
                      {item.name}
                    </Link>
                  </td>
                  <td data-label="Art">{documentTemplateKindLabel(item.kind)}</td>
                  <td className="row-control" data-label="Aktiv">
                    <TemplateActiveSwitch
                      id={item.id}
                      name={item.name}
                      active={item.active}
                      hideText
                      onChanged={(active) => onActive(item.id, active)}
                      onError={setError}
                    />
                  </td>
                  <RowActions>
                    <OpenAction name={item.name} to={`/administration/vorlagen/${item.id}`} />
                  </RowActions>
                </LinkRow>
              ))}
            </ListTable>
          ) : null}
        </Panel>
        <MailTemplateList />
      </div>
    </section>
  );
}
