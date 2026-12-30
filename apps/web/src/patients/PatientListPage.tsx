import { useEffect, useState } from 'react';
import type { PatientListResponse } from '@hp/shared';
import { Link } from 'react-router';
import { ApiError, api } from '../api';
import { PatientActiveSwitch } from './PatientActiveSwitch';
import { formatGermanDate } from './format';

export function PatientListPage() {
  const [searchInput, setSearchInput] = useState('');
  const [query, setQuery] = useState('');
  const [activeOnly, setActiveOnly] = useState(true);
  const [page, setPage] = useState(1);
  const [data, setData] = useState<PatientListResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setQuery((current) => {
        if (current === searchInput) return current;
        setPage(1);
        return searchInput;
      });
    }, 250);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams({
      activeOnly: activeOnly ? 'true' : 'false',
      page: String(page),
    });
    if (query.trim()) params.set('q', query.trim());
    setLoading(true);
    setError(null);
    api<PatientListResponse>(`/api/patients?${params}`, { signal: controller.signal })
      .then((result) => {
        if (result.items.length === 0 && result.page > 1 && result.total > 0) {
          setPage(result.page - 1);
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
  }, [query, activeOnly, page, reloadKey]);

  const total = data?.total ?? 0;
  const pageSize = data?.pageSize ?? 30;
  const pages = Math.max(1, Math.ceil(total / pageSize));

  return (
    <section className="page">
      <header className="page-head">
        <div>
          <h1>Patienten</h1>
          {error && !data ? null : (
            <p className="muted">
              {loading && !data ? 'Liste wird geladen …' : `${total} Patienten`}
            </p>
          )}
        </div>
        <Link className="button" to="/patienten/neu">
          Patient anlegen
        </Link>
      </header>
      <div className="toolbar">
        <input
          type="search"
          name="q"
          aria-label="Suche nach Name oder E-Mail"
          placeholder="Name oder E-Mail"
          value={searchInput}
          onChange={(event) => setSearchInput(event.target.value)}
        />
        <label className="checkline">
          <input
            type="checkbox"
            name="activeOnly"
            checked={activeOnly}
            onChange={(event) => {
              setActiveOnly(event.target.checked);
              setPage(1);
            }}
          />
          Nur aktive
        </label>
      </div>
      {error ? <p className="banner error">{error}</p> : null}
      {error && !data ? null : (
        <div className="table-wrap cards">
          <table className="data cards">
            <thead>
              <tr>
                <th>Name</th>
                <th>E-Mail</th>
                <th>Ort</th>
                <th>Geburtsdatum</th>
                <th>Aktiv</th>
              </tr>
            </thead>
            <tbody>
              {(data?.items ?? []).map((patient) => (
                <tr key={patient.id}>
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
                  <td data-label="Aktiv">
                    <PatientActiveSwitch
                      id={patient.id}
                      name={patient.name}
                      active={patient.active}
                      disabled={patient.pendingDeletion}
                      onChanged={() => setReloadKey((value) => value + 1)}
                      onError={setError}
                    />
                  </td>
                </tr>
              ))}
              {!loading && !error && data?.items.length === 0 ? (
                <tr>
                  <td colSpan={5} className="muted">
                    Keine Patienten.
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      )}
      {total > pageSize ? (
        <div className="pager">
          <button
            type="button"
            className="button ghost"
            disabled={page <= 1}
            onClick={() => setPage((current) => Math.max(1, current - 1))}
          >
            Zurück
          </button>
          <p>
            Seite {page} von {pages}
          </p>
          <button
            type="button"
            className="button ghost"
            disabled={page >= pages}
            onClick={() => setPage((current) => current + 1)}
          >
            Weiter
          </button>
        </div>
      ) : null}
    </section>
  );
}
