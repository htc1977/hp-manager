import { useEffect, useState } from 'react';
import {
  CANCELLATION_STATUSES,
  PAYMENT_STATUSES,
  REMINDER_STATUSES,
  canIssueInvoices,
  isInvoiceStatusFilter,
  todayInBerlin,
  type InvoiceListResponse,
  type InvoiceStatusFilter,
  type ReminderStatus,
} from '@hp/shared';
import { Link, useSearchParams } from 'react-router';
import { ApiError, api } from '../api';
import { useAuth } from '../auth/auth-context';
import { isCompleteDate, isOrderedRange } from '../date-filter';
import { formatGermanDate } from '../patients/format';
import { formatMoney } from './format';
import { InvoiceBadge } from './InvoiceBadge';
import {
  capitalize,
  hasActiveFilters,
  listPaymentBadge,
  listSummary,
  reminderBadge,
} from './invoice-status';

export function InvoiceListPage() {
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const patientId = params.get('patientId') ?? '';
  const [q, setQ] = useState(params.get('q') ?? '');
  const requested = params.get('payment');
  const [payment, setPayment] = useState<InvoiceStatusFilter | 'all'>(
    isInvoiceStatusFilter(requested) ? requested : 'all',
  );
  const [reminder, setReminder] = useState<ReminderStatus | 'all'>('all');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState<InvoiceListResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const canIssue = user ? canIssueInvoices(user.role) : false;
  const today = todayInBerlin();

  useEffect(() => {
    if (!isCompleteDate(from) || !isCompleteDate(to)) return;
    if (!isOrderedRange(from, to)) {
      setData(null);
      setError('Der Zeitraum ist ungültig.');
      return;
    }
    const controller = new AbortController();
    setError(null);
    const query = new URLSearchParams({ page: String(page) });
    if (patientId) query.set('patientId', patientId);
    if (q.trim()) query.set('q', q.trim());
    if (payment !== 'all') query.set('payment', payment);
    if (reminder !== 'all') query.set('reminder', reminder);
    if (from) query.set('from', from);
    if (to) query.set('to', to);
    api<InvoiceListResponse>(`/api/invoices?${query}`, { signal: controller.signal })
      .then(setData)
      .catch((caught: unknown) => {
        if (caught instanceof DOMException && caught.name === 'AbortError') return;
        setData(null);
        setError(
          caught instanceof ApiError ? caught.message : 'Die Rechnungen sind nicht erreichbar.',
        );
      });
    return () => controller.abort();
  }, [page, patientId, q, payment, reminder, from, to]);

  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;
  const filtered = hasActiveFilters({ patientId, q, payment, reminder, from, to });
  const summary = data ? listSummary(data) : null;

  function resetFilters() {
    setQ('');
    setPayment('all');
    setReminder('all');
    setFrom('');
    setTo('');
    setPage(1);
    setParams(new URLSearchParams(), { replace: true });
  }

  return (
    <section className="page">
      <header className="page-head">
        <div>
          <h1>Rechnungen</h1>
          <p className="muted">Ausstellung, Zahlung und Zahlungserinnerung.</p>
        </div>
        {canIssue ? (
          <Link className="button" to="/rechnungen/neu">
            Rechnung erstellen
          </Link>
        ) : null}
      </header>
      <div className="toolbar compact">
        <label className="field toolbar-search">
          Suche
          <input
            type="search"
            placeholder="Nummer oder Patient"
            value={q}
            onChange={(event) => {
              setQ(event.target.value);
              setPage(1);
            }}
          />
        </label>
        <label className="field">
          Zahlung
          <select
            value={payment}
            onChange={(event) => {
              const next = event.target.value as InvoiceStatusFilter | 'all';
              setPayment(next);
              setPage(1);
              const copy = new URLSearchParams(params);
              if (next === 'all') copy.delete('payment');
              else copy.set('payment', next);
              setParams(copy, { replace: true });
            }}
          >
            <option value="all">Alle</option>
            {[...PAYMENT_STATUSES, ...CANCELLATION_STATUSES].map((item) => (
              <option key={item.key} value={item.key}>
                {capitalize(item.label)}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          Erinnerung
          <select
            value={reminder}
            onChange={(event) => {
              setReminder(event.target.value as ReminderStatus | 'all');
              setPage(1);
            }}
          >
            <option value="all">Alle</option>
            {REMINDER_STATUSES.map((item) => (
              <option key={item.key} value={item.key}>
                {capitalize(item.label)}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          Von
          <input
            type="date"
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
            value={to}
            onChange={(event) => {
              setTo(event.target.value);
              setPage(1);
            }}
          />
        </label>
        {filtered ? (
          <button type="button" className="button ghost" onClick={resetFilters}>
            Filter zurücksetzen
          </button>
        ) : null}
      </div>
      {error ? <p className="banner error">{error}</p> : null}
      {!data && !error ? <p>Rechnungen werden geladen …</p> : null}
      {!error && data && data.items.length === 0 ? (
        <p className="muted">Keine Rechnungen in dieser Auswahl.</p>
      ) : null}
      {data && summary && data.items.length > 0 ? (
        <div className="stack">
          <p className="list-summary" role="status">
            <span>{summary.count}</span>
            <span>
              Summe <strong>{summary.sum}</strong>
              {summary.note ? <span className="muted"> ({summary.note})</span> : null}
            </span>
          </p>
          <div className="table-wrap cards">
            <table className="data dense cards">
              <thead>
                <tr>
                  <th className="nowrap">Nummer</th>
                  <th className="nowrap">Datum</th>
                  <th className="nowrap">Fällig</th>
                  <th>Patient</th>
                  <th>Titel</th>
                  <th className="num">Betrag</th>
                  <th>Zahlung</th>
                  <th>Erinnerung</th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((item) => {
                  const overdue =
                    !item.cancellationStatus && item.paymentStatus === 'open' && item.dueOn < today;
                  const reminded = reminderBadge(item);
                  return (
                    <tr key={item.id} className={overdue ? 'is-overdue' : undefined}>
                      <td
                        className={
                          item.number.length > 16 ? 'card-title wrap-long' : 'card-title nowrap'
                        }
                      >
                        <Link to={`/rechnungen/${item.id}`}>{item.number}</Link>
                      </td>
                      <td className="nowrap" data-label="Datum">
                        {formatGermanDate(item.issuedOn)}
                      </td>
                      <td className="nowrap" data-label="Fällig">
                        {item.cancellationStatus === 'cancellation'
                          ? '—'
                          : formatGermanDate(item.dueOn)}
                      </td>
                      <td className="truncate" data-label="Patient" title={item.patientName}>
                        <Link to={`/patienten/${item.patientId}`}>{item.patientName}</Link>
                      </td>
                      <td className="truncate" data-label="Titel" title={item.title}>
                        {item.title}
                      </td>
                      <td className="num" data-label="Betrag">
                        {formatMoney(item.grossAmount)}
                      </td>
                      <td data-label="Zahlung">
                        <InvoiceBadge badge={listPaymentBadge(item)} />
                      </td>
                      <td data-label="Erinnerung">
                        {reminded ? <InvoiceBadge badge={reminded} /> : '—'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}
      {data && data.total > data.pageSize ? (
        <div className="pager">
          <button
            type="button"
            className="button ghost"
            disabled={page <= 1}
            onClick={() => setPage((current) => current - 1)}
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
