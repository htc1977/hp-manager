import { useEffect, useState } from 'react';
import { canIssueInvoices, type SessionListResponse } from '@hp/shared';
import { Link } from 'react-router';
import { ApiError, api } from '../api';
import { useAuth } from '../auth/auth-context';
import { isCompleteDate, isOrderedRange } from '../date-filter';
import { formatGermanDate } from '../patients/format';
import { PatientFilter, type PatientChoice } from './PatientFilter';
import { SessionBillingSwitch } from './SessionBillingSwitch';
import { formatSessionTiming } from './format';

type BillingFilter = 'unbilled' | 'billed' | 'all';

const titles: Record<BillingFilter, string> = {
  unbilled: 'Nicht abgerechnete Sitzungen',
  billed: 'Abgerechnete Sitzungen',
  all: 'Sitzungen',
};

export function SessionListPage() {
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [billing, setBilling] = useState<BillingFilter>('unbilled');
  const [patient, setPatient] = useState<PatientChoice | null>(null);
  const [page, setPage] = useState(1);
  const [data, setData] = useState<SessionListResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [reloadKey, setReloadKey] = useState(0);
  const [selected, setSelected] = useState<number[]>([]);
  const { user } = useAuth();
  const canIssue = user ? canIssueInvoices(user.role) : false;

  useEffect(() => {
    if (!isCompleteDate(from) || !isCompleteDate(to)) return;
    if (!isOrderedRange(from, to)) {
      setData(null);
      setError('Der Zeitraum ist ungültig.');
      setLoading(false);
      return;
    }
    const controller = new AbortController();
    const params = new URLSearchParams({
      billing,
      page: String(page),
    });
    if (from) params.set('from', from);
    if (to) params.set('to', to);
    if (patient) params.set('patientId', String(patient.id));
    setLoading(true);
    setError(null);
    api<SessionListResponse>(`/api/sessions?${params}`, { signal: controller.signal })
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
          caught instanceof ApiError
            ? caught.message
            : 'Die Sitzungsübersicht ist nicht erreichbar.',
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [from, to, billing, patient, page, reloadKey]);

  const total = data?.total ?? 0;
  const pageSize = data?.pageSize ?? 30;
  const pages = Math.max(1, Math.ceil(total / pageSize));

  return (
    <section className="page">
      <header className="page-head">
        <div>
          <h1>{titles[billing]}</h1>
          {error && !data ? null : (
            <p className="muted">
              {loading && !data ? 'Liste wird geladen …' : `${total} Sitzungen`}
            </p>
          )}
        </div>
        {canIssue ? (
          <Link
            className={invoiceHref(data?.items ?? [], selected) ? 'button' : 'button ghost'}
            to={invoiceHref(data?.items ?? [], selected) ?? '/rechnungen/neu'}
            aria-disabled={invoiceHref(data?.items ?? [], selected) === null}
            onClick={(event) => {
              if (!invoiceHref(data?.items ?? [], selected)) event.preventDefault();
            }}
          >
            Rechnung erstellen
          </Link>
        ) : null}
      </header>
      {mixedPatients(data?.items ?? [], selected) ? (
        <p className="banner note">Bitte nur Sitzungen eines Patienten auswählen.</p>
      ) : null}
      <div className="toolbar">
        <label className="field">
          Von
          <input
            type="date"
            name="from"
            aria-label="Zeitraum von"
            value={from}
            onChange={(event) => {
              setFrom(event.target.value);
              setPage(1);
            }}
          />
        </label>
        <label className="field">
          Bis
          <input
            type="date"
            name="to"
            aria-label="Zeitraum bis"
            value={to}
            onChange={(event) => {
              setTo(event.target.value);
              setPage(1);
            }}
          />
        </label>
        <PatientFilter
          selected={patient}
          onSelect={(next) => {
            setPatient(next);
            setPage(1);
          }}
        />
        <label className="field">
          Status
          <select
            name="billing"
            aria-label="Abrechnungsstatus"
            value={billing}
            onChange={(event) => {
              setBilling(event.target.value as BillingFilter);
              setPage(1);
            }}
          >
            <option value="unbilled">nicht abgerechnet</option>
            <option value="billed">abgerechnet</option>
            <option value="all">alle</option>
          </select>
        </label>
      </div>
      {error ? <p className="banner error">{error}</p> : null}
      {error && !data ? null : (
        <div className="table-wrap cards">
          <table className="data cards">
            <thead>
              <tr>
                {canIssue ? <th>Auswahl</th> : null}
                <th>Datum</th>
                <th>Patient</th>
                <th>Zeit</th>
                <th>Inhalt</th>
                <th>Abrechnung</th>
              </tr>
            </thead>
            <tbody>
              {(data?.items ?? []).map((session) => (
                <tr key={session.id}>
                  {canIssue ? (
                    <td className="card-select" data-label="Auswahl">
                      {session.billingStatus === 'unbilled' ? (
                        <input
                          type="checkbox"
                          checked={selected.includes(session.id)}
                          aria-label={`Sitzung vom ${formatGermanDate(session.date)} auswählen`}
                          onChange={(event) =>
                            setSelected((current) =>
                              event.target.checked
                                ? [...current, session.id]
                                : current.filter((id) => id !== session.id),
                            )
                          }
                        />
                      ) : null}
                    </td>
                  ) : null}
                  <td className="card-title">
                    <Link
                      className="row-link"
                      to={`/patienten/${session.patientId}/sitzungen/${session.id}`}
                    >
                      {formatGermanDate(session.date)}
                    </Link>
                  </td>
                  <td data-label="Patient">
                    <Link className="row-link" to={`/patienten/${session.patientId}`}>
                      {session.patientName}
                    </Link>
                  </td>
                  <td className="nowrap" data-label="Zeit">
                    {formatSessionTiming(session)}
                  </td>
                  <td className="excerpt excerpt-lines">{session.excerpt}</td>
                  <td data-label="Abrechnung">
                    <SessionBillingSwitch
                      id={session.id}
                      billed={session.billingStatus === 'billed'}
                      onChanged={() => setReloadKey((value) => value + 1)}
                      onError={setError}
                    />
                  </td>
                </tr>
              ))}
              {!loading && !error && data?.items.length === 0 ? (
                <tr>
                  <td colSpan={canIssue ? 6 : 5} className="muted">
                    Keine Sitzungen in dieser Auswahl.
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

function mixedPatients(items: SessionListResponse['items'], selected: number[]): boolean {
  const patients = new Set(
    items.filter((item) => selected.includes(item.id)).map((item) => item.patientId),
  );
  return patients.size > 1;
}

function invoiceHref(items: SessionListResponse['items'], selected: number[]): string | null {
  const chosen = items.filter((item) => selected.includes(item.id));
  const patients = new Set(chosen.map((item) => item.patientId));
  if (chosen.length === 0 || patients.size !== 1) return null;
  const patientId = chosen[0]?.patientId;
  return `/rechnungen/neu?patientId=${patientId}&sessions=${chosen.map((item) => item.id).join(',')}`;
}
