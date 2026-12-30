import { useEffect, useState } from 'react';
import type { AppointmentListResponse } from '@hp/shared';
import { OriginLink as Link } from '../components/origin';
import { ApiError, api } from '../api';
import { EmptyState } from '../components/empty-state';
import { LinkRow, ListLoading, Pager } from '../components/list-controls';
import { countLabel, fallbackPage, readChoice } from '../components/list-state';
import { useListParams } from '../components/use-list-params';
import {
  APPOINTMENT_RANGES,
  APPOINTMENT_RANGE_LABELS,
  patientAppointmentsPath,
  type AppointmentRange,
} from '../patients/overview';
import { StatusPill } from './AppointmentListPage';
import { formatAppointmentRange } from './format';
import {
  ChoiceGroup,
  CreateAction,
  ListTable,
  OpenAction,
  Panel,
  RowActions,
} from '../components/page-layout';

const DEFAULTS = { range: 'upcoming' };

const EMPTY: Record<AppointmentRange, { title: string; text: string }> = {
  upcoming: {
    title: 'Keine kommenden Termine',
    text: 'Für diesen Patienten ist ab heute kein Termin eingetragen.',
  },
  past: {
    title: 'Keine vergangenen Termine',
    text: 'Für diesen Patienten gibt es keine Termine vor dem heutigen Tag.',
  },
  all: {
    title: 'Noch keine Termine',
    text: 'Hier erscheinen alle Termine dieses Patienten.',
  },
};

export function PatientAppointments({ patientId }: { patientId: number }) {
  const { params, update, page, setPage } = useListParams(undefined, DEFAULTS);
  const range = readChoice(params, 'range', APPOINTMENT_RANGES, 'upcoming');
  const [data, setData] = useState<AppointmentListResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const path = patientAppointmentsPath(patientId, range, page);

  useEffect(() => {
    const controller = new AbortController();
    setError(null);
    api<AppointmentListResponse>(path, { signal: controller.signal })
      .then((result) => {
        const last = fallbackPage(result);
        if (last !== null) setPage(last);
        else setData(result);
      })
      .catch((caught: unknown) => {
        if (caught instanceof DOMException && caught.name === 'AbortError') return;
        setData(null);
        setError(
          caught instanceof ApiError ? caught.message : 'Die Termine sind nicht erreichbar.',
        );
      });
    return () => controller.abort();
  }, [path]);

  return (
    <Panel
      title="Termine"
      actions={<CreateAction kind="appointment" to={`/termine/neu?patientId=${patientId}`} />}
    >
      <ChoiceGroup
        label="Zeitraum"
        options={APPOINTMENT_RANGES.map((key) => ({ key, label: APPOINTMENT_RANGE_LABELS[key] }))}
        value={range}
        onChange={(item) => update({ range: item })}
      />
      {error ? <p className="banner error">{error}</p> : null}
      {!data && !error ? <ListLoading>Termine werden geladen …</ListLoading> : null}
      {data?.items.length === 0 ? (
        <EmptyState
          title={EMPTY[range].title}
          actions={
            range === 'all' ? null : (
              <button
                type="button"
                className="button ghost"
                onClick={() => update({ range: 'all' })}
              >
                Alle Termine anzeigen
              </button>
            )
          }
        >
          {EMPTY[range].text}
        </EmptyState>
      ) : null}
      {data && data.items.length > 0 ? (
        <>
          <p className="list-summary" role="status">
            {countLabel(data.total, 'Termin', 'Termine')}
          </p>
          <ListTable className="ruled" columns={['Zeit', 'Titel', 'Status']}>
            {data.items.map((item) => (
              <LinkRow key={item.id} to={`/termine/${item.id}`}>
                <td className="card-title">
                  <Link className="row-link" to={`/termine/${item.id}`}>
                    {formatAppointmentRange(item.startsAt, item.endsAt)}
                  </Link>
                </td>
                <td data-label="Titel">{item.title}</td>
                <td data-label="Status">
                  <StatusPill status={item.status} />
                </td>
                <RowActions>
                  <OpenAction name={`Termin ${item.title}`} to={`/termine/${item.id}`} />
                </RowActions>
              </LinkRow>
            ))}
          </ListTable>
          <Pager page={page} total={data.total} pageSize={data.pageSize} onPage={setPage} />
        </>
      ) : null}
    </Panel>
  );
}
