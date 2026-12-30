import { useEffect, useState } from 'react';
import {
  appointmentStatusLabel,
  type AppointmentListResponse,
  type AppointmentStatus,
} from '@hp/shared';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { ApiError, api } from '../api';
import { EmptyState } from '../components/empty-state';
import { ListLoading } from '../components/list-controls';
import { isCompleteDate, isOrderedRange } from '../date-filter';
import { PatientFilter, type PatientChoice } from '../sessions/PatientFilter';
import { AppointmentWeekCalendar } from './AppointmentWeekCalendar';
import { formatAppointmentRange } from './format';

type StatusFilter = AppointmentStatus | 'all';
type OverviewView = 'week' | 'day' | 'list';
const VIEW_KEY = 'hp.appointments-view';

function storedView(calendarOnly: boolean): OverviewView {
  const value = localStorage.getItem(VIEW_KEY);
  if (calendarOnly) return value === 'day' ? 'day' : 'week';
  return value === 'day' || value === 'list' || value === 'week' ? value : 'week';
}

export function AppointmentListPage() {
  const navigate = useNavigate();
  const [search] = useSearchParams();
  // Ein Link „Zum Kalender“ öffnet den Kalender, auch wenn zuletzt die Liste gewählt war.
  const [view, setView] = useState<OverviewView>(() =>
    storedView(search.get('view') === 'calendar'),
  );
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [status, setStatus] = useState<StatusFilter>('all');
  const [patient, setPatient] = useState<PatientChoice | null>(null);
  const [page, setPage] = useState(1);
  const [data, setData] = useState<AppointmentListResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!isCompleteDate(from) || !isCompleteDate(to)) return;
    if (!isOrderedRange(from, to)) {
      setData(null);
      setError('Der Zeitraum ist ungültig.');
      setLoading(false);
      return;
    }
    const controller = new AbortController();
    const params = new URLSearchParams({ status, page: String(page) });
    if (from) params.set('from', from);
    if (to) params.set('to', to);
    if (patient) params.set('patientId', String(patient.id));
    setLoading(true);
    setError(null);
    api<AppointmentListResponse>(`/api/appointments?${params}`, { signal: controller.signal })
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
          caught instanceof ApiError ? caught.message : 'Die Termine sind nicht erreichbar.',
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [from, to, status, patient, page]);

  const total = data?.total ?? 0;
  const pageSize = data?.pageSize ?? 30;
  const pages = Math.max(1, Math.ceil(total / pageSize));

  const filtered = Boolean(from || to || patient) || status !== 'all';
  const empty = view === 'list' && !error && data?.items.length === 0;

  function resetFilters() {
    setFrom('');
    setTo('');
    setStatus('all');
    setPatient(null);
    setPage(1);
  }

  return (
    <section className="page calendar-page">
      <header className="page-head">
        <div>
          <h1>Termine</h1>
          {error && !data ? null : (
            <p className="muted">
              {loading && !data
                ? 'Liste wird geladen …'
                : from || to
                  ? `${total} ${total === 1 ? 'Termin' : 'Termine'} im gewählten Zeitraum`
                  : `${total} ${total === 1 ? 'Termin' : 'Termine'} ab heute`}
            </p>
          )}
        </div>
        {empty && !filtered ? null : (
          <Link className="button" to="/termine/neu">
            Termin anlegen
          </Link>
        )}
      </header>
      {error ? <p className="banner error">{error}</p> : null}
      <div className="toolbar calendar-views" role="tablist" aria-label="Ansicht">
        {(['week', 'day', 'list'] as const).map((item) => (
          <button
            key={item}
            type="button"
            role="tab"
            aria-selected={view === item}
            className={view === item ? 'button' : 'button ghost'}
            onClick={() => {
              setView(item);
              localStorage.setItem(VIEW_KEY, item);
            }}
          >
            {item === 'week' ? 'Woche' : item === 'day' ? 'Tag' : 'Liste'}
          </button>
        ))}
      </div>
      {view !== 'list' ? (
        <AppointmentWeekCalendar
          startsAt=""
          endsAt=""
          view={view}
          onPick={(localStart) => navigate(`/termine/neu?start=${encodeURIComponent(localStart)}`)}
          onOpen={(id) => navigate(`/termine/${id}`)}
        />
      ) : null}
      {view === 'list' ? (
        <>
          <div className="toolbar">
            <label className="field">
              Von
              <input
                type="date"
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
                aria-label="Terminstatus"
                value={status}
                onChange={(event) => {
                  setStatus(event.target.value as StatusFilter);
                  setPage(1);
                }}
              >
                <option value="all">alle</option>
                <option value="confirmed">bestätigt</option>
                <option value="externally_changed">extern geändert</option>
                <option value="externally_deleted">extern gelöscht</option>
                <option value="cancelled">abgesagt</option>
              </select>
            </label>
          </div>
          {loading && !data ? <ListLoading>Termine werden geladen …</ListLoading> : null}
          {empty && filtered ? (
            <EmptyState
              title="Keine Termine in dieser Auswahl"
              actions={
                <button type="button" className="button ghost" onClick={resetFilters}>
                  Filter zurücksetzen
                </button>
              }
            >
              Zu den gewählten Filtern gibt es keine Termine.
            </EmptyState>
          ) : null}
          {empty && !filtered ? (
            <EmptyState
              title="Keine Termine ab heute"
              actions={
                <Link className="button" to="/termine/neu">
                  Termin anlegen
                </Link>
              }
            >
              Die Liste zeigt Termine ab dem heutigen Tag. Frühere Termine erscheinen über den
              Filter „Von“.
            </EmptyState>
          ) : null}
          {data && data.items.length > 0 ? (
            <div className="table-wrap cards">
              <table className="data cards ruled">
                <thead>
                  <tr>
                    <th>Zeit</th>
                    <th>Patient</th>
                    <th>Titel</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {(data?.items ?? []).map((item) => (
                    <tr key={item.id}>
                      <td className="card-title">
                        <Link className="row-link" to={`/termine/${item.id}`}>
                          {formatAppointmentRange(item.startsAt, item.endsAt)}
                        </Link>
                      </td>
                      <td data-label="Patient">{item.patientName}</td>
                      <td data-label="Titel">{item.title}</td>
                      <td data-label="Status">
                        <span>
                          <StatusPill status={item.status} />
                          {item.openTask ? <span className="muted"> · Konflikt</span> : null}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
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
        </>
      ) : null}
    </section>
  );
}

export function StatusPill({ status }: { status: string }) {
  const tone =
    status === 'externally_deleted' || status === 'cancelled'
      ? 'bad'
      : status === 'externally_changed'
        ? 'warn'
        : '';
  return <span className={tone ? `pill ${tone}` : 'pill'}>{appointmentStatusLabel(status)}</span>;
}
