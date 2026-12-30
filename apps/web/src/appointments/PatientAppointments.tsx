import { useEffect, useState } from 'react';
import type { AppointmentListResponse } from '@hp/shared';
import { Link } from 'react-router';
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
    <section className="panel stack">
      <div className="panel-head">
        <h2>Termine</h2>
        <Link className="button" to={`/termine/neu?patientId=${patientId}`}>
          Termin anlegen
        </Link>
      </div>
      <div className="choice-row" role="group" aria-label="Zeitraum">
        {APPOINTMENT_RANGES.map((item) => (
          <button
            key={item}
            type="button"
            aria-pressed={range === item}
            className={range === item ? 'button' : 'button ghost'}
            onClick={() => update({ range: item })}
          >
            {APPOINTMENT_RANGE_LABELS[item]}
          </button>
        ))}
      </div>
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
          <div className="table-wrap cards">
            <table className="data cards list ruled">
              <thead>
                <tr>
                  <th>Zeit</th>
                  <th>Titel</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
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
                  </LinkRow>
                ))}
              </tbody>
            </table>
          </div>
          <Pager page={page} total={data.total} pageSize={data.pageSize} onPage={setPage} />
        </>
      ) : null}
    </section>
  );
}
