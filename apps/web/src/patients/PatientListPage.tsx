import { useEffect, useState } from 'react';
import { PATIENT_SORT, type PatientListResponse, type PatientSortKey } from '@hp/shared';
import { Link } from 'react-router';
import { ApiError, api } from '../api';
import { EmptyState } from '../components/empty-state';
import { CardSort, LinkRow, ListLoading, Pager, SortHeader } from '../components/list-controls';
import { countLabel, fallbackPage, withSort, type SortOption } from '../components/list-state';
import { useListParams, useParamInput } from '../components/use-list-params';
import { PatientActiveSwitch } from './PatientActiveSwitch';
import { formatGermanDate } from './format';

const DEFAULTS = { activeOnly: 'true' };

const COLUMNS: SortOption<PatientSortKey>[] = [
  { key: 'name', label: 'Name', first: 'asc' },
  { key: 'email', label: 'E-Mail', first: 'asc' },
  { key: 'city', label: 'Ort', first: 'asc' },
  { key: 'birthDate', label: 'Geburtsdatum', first: 'asc' },
];

export function PatientListPage() {
  const { params, update, page, setPage, sort, setSort } = useListParams(PATIENT_SORT, DEFAULTS);
  const query = params.get('q') ?? '';
  const activeOnly = params.get('activeOnly') !== 'false';
  const search = useParamInput(query, (q) => update({ q }), 250);
  const request = withSort(
    new URLSearchParams({ activeOnly: String(activeOnly), page: String(page) }),
    sort,
  );
  if (query.trim()) request.set('q', query.trim());
  const path = `/api/patients?${request}`;
  const [data, setData] = useState<PatientListResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    api<PatientListResponse>(path, { signal: controller.signal })
      .then((result) => {
        const last = fallbackPage(result);
        if (last !== null) {
          setPage(last);
          return;
        }
        setData(result);
      })
      .catch((caught: unknown) => {
        if (caught instanceof DOMException && caught.name === 'AbortError') return;
        setData(null);
        setError(
          caught instanceof ApiError ? caught.message : 'Die Patientenliste ist nicht erreichbar.',
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [path, reloadKey]);

  const total = data?.total ?? 0;
  const pageSize = data?.pageSize ?? 30;

  const empty = !error && data?.items.length === 0;
  const searching = query.trim() !== '';

  return (
    <section className="page">
      <header className="page-head">
        <div>
          <h1>Patienten</h1>
          {data ? <p className="muted">{countLabel(total, 'Patient', 'Patienten')}</p> : null}
        </div>
        {empty && !searching ? null : (
          <Link className="button" to="/patienten/neu">
            Patient anlegen
          </Link>
        )}
      </header>
      <div className="toolbar">
        <input
          type="search"
          name="q"
          aria-label="Suche nach Name oder E-Mail"
          placeholder="Name oder E-Mail"
          value={search.input}
          onChange={(event) => search.change(event.target.value)}
        />
        <label className="checkline">
          <input
            type="checkbox"
            name="activeOnly"
            checked={activeOnly}
            onChange={(event) => update({ activeOnly: String(event.target.checked) })}
          />
          Nur aktive
        </label>
        <CardSort options={COLUMNS} sort={sort} onSort={setSort} />
      </div>
      {error ? <p className="banner error">{error}</p> : null}
      {loading && !data ? <ListLoading>Liste wird geladen …</ListLoading> : null}
      {empty && searching ? (
        <EmptyState
          title="Keine Patienten gefunden"
          actions={
            <button
              type="button"
              className="button ghost"
              onClick={() => {
                search.reset();
                update({ q: '' });
              }}
            >
              Filter zurücksetzen
            </button>
          }
        >
          Die Suche trifft einen Teil des Namens oder der E-Mail-Adresse.
        </EmptyState>
      ) : null}
      {empty && !searching ? (
        <EmptyState
          title="Noch keine Patienten"
          actions={
            <Link className="button" to="/patienten/neu">
              Patient anlegen
            </Link>
          }
        >
          Hier stehen die Patienten der Praxis. Ein Klick auf einen Eintrag öffnet die Akte.
        </EmptyState>
      ) : null}
      {!data || data.items.length === 0 ? null : (
        <div className="table-wrap cards">
          <table className="data cards list">
            <thead>
              <tr>
                {COLUMNS.map((option) => (
                  <SortHeader key={option.key} option={option} sort={sort} onSort={setSort} />
                ))}
                <th>Aktiv</th>
              </tr>
            </thead>
            <tbody>
              {(data?.items ?? []).map((patient) => (
                <LinkRow key={patient.id} to={`/patienten/${patient.id}`}>
                  <td className="card-title">
                    <Link className="row-link" to={`/patienten/${patient.id}`}>
                      {patient.name}
                    </Link>
                    {patient.pendingDeletion ? (
                      <span className="muted"> · Löschung vorgemerkt</span>
                    ) : null}
                  </td>
                  <td data-label="E-Mail">{patient.email}</td>
                  <td data-label="Ort">{patient.city}</td>
                  <td data-label="Geburtsdatum">{formatGermanDate(patient.birthDate)}</td>
                  <td className="row-control" data-label="Aktiv">
                    <PatientActiveSwitch
                      id={patient.id}
                      name={patient.name}
                      active={patient.active}
                      disabled={patient.pendingDeletion}
                      undoable
                      onChanged={() => setReloadKey((value) => value + 1)}
                      onError={setError}
                    />
                  </td>
                </LinkRow>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Pager page={page} total={total} pageSize={pageSize} onPage={setPage} />
    </section>
  );
}
