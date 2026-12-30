import { useEffect, useState } from 'react';
import type { TherapyPlanListItem } from '@hp/shared';
import { OriginLink as Link } from '../components/origin';
import { ApiError, api } from '../api';
import { EmptyState } from '../components/empty-state';
import { LinkRow, ListLoading } from '../components/list-controls';
import { formatGermanDate } from '../patients/format';
import { CreateAction, ListTable, OpenAction, Panel, RowActions } from '../components/page-layout';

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

  const empty = !error && items?.length === 0;

  return (
    <Panel
      id="therapieplaene"
      title="Therapiepläne"
      actions={<CreateAction kind="therapy" to={`/patienten/${patientId}/therapieplaene/neu`} />}
    >
      {error ? <p className="banner error">{error}</p> : null}
      {loading && !items ? <ListLoading>Therapiepläne werden geladen …</ListLoading> : null}
      {empty ? (
        <EmptyState title="Noch kein Therapieplan">
          Therapiepläne halten Ziele und das geplante Vorgehen für diesen Patienten fest.
        </EmptyState>
      ) : null}
      {items && items.length > 0 ? (
        <ListTable columns={['Datum', 'Titel', 'Inhalt']}>
          {items.map((item) => {
            const to = `/patienten/${patientId}/therapieplaene/${item.id}`;
            return (
              <LinkRow key={item.id} to={to}>
                <td data-label="Datum">{formatGermanDate(item.date)}</td>
                <td className="card-title">
                  <Link className="row-link" to={to}>
                    {item.title}
                  </Link>
                </td>
                <td className="excerpt-lines">{item.excerpt}</td>
                <RowActions>
                  <OpenAction name={item.title} to={to} />
                </RowActions>
              </LinkRow>
            );
          })}
        </ListTable>
      ) : null}
    </Panel>
  );
}
