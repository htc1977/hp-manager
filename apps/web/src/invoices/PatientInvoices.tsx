import { useEffect, useState } from 'react';
import {
  CANCELLATION_STATUSES,
  INVOICE_SORT,
  PAYMENT_STATUSES,
  isInvoiceStatusFilter,
  todayInBerlin,
  type InvoiceListResponse,
  type InvoiceSortKey,
  type InvoiceStatusFilter,
  type PatientDetail,
} from '@hp/shared';
import { Link } from 'react-router';
import { ApiError, api } from '../api';
import { useAuth } from '../auth/auth-context';
import { EmptyState } from '../components/empty-state';
import { CardSort, LinkRow, ListLoading, Pager, SortHeader } from '../components/list-controls';
import { fallbackPage, withSort, type SortOption } from '../components/list-state';
import { useListParams } from '../components/use-list-params';
import { formatGermanDate } from '../patients/format';
import { inactiveHint, invoiceAction } from '../patients/overview';
import { QuickActionButton } from '../patients/PatientOverview';
import { formatMoney } from './format';
import { InvoiceBadge } from './InvoiceBadge';
import { capitalize, listPaymentBadge, listSummary } from './invoice-status';

const DEFAULTS = { payment: 'all' };
const BY_NUMBER: SortOption<InvoiceSortKey> = { key: 'number', label: 'Nummer', first: 'desc' };
const BY_DATE: SortOption<InvoiceSortKey> = { key: 'date', label: 'Datum', first: 'desc' };
const BY_AMOUNT: SortOption<InvoiceSortKey> = { key: 'amount', label: 'Betrag', first: 'desc' };

export function PatientInvoices({ patient }: { patient: PatientDetail }) {
  const { user } = useAuth();
  const { params, update, page, setPage, sort, setSort } = useListParams(INVOICE_SORT, DEFAULTS);
  const requested = params.get('payment');
  const payment: InvoiceStatusFilter | 'all' = isInvoiceStatusFilter(requested) ? requested : 'all';
  const [data, setData] = useState<InvoiceListResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const action = invoiceAction(patient, user?.role);
  const hint = action ? inactiveHint([action]) : null;
  const today = todayInBerlin();

  const query = withSort(
    new URLSearchParams({ patientId: String(patient.id), page: String(page) }),
    sort,
  );
  if (payment !== 'all') query.set('payment', payment);
  const path = `/api/invoices?${query}`;

  useEffect(() => {
    const controller = new AbortController();
    setError(null);
    api<InvoiceListResponse>(path, { signal: controller.signal })
      .then((result) => {
        const last = fallbackPage(result);
        if (last !== null) setPage(last);
        else setData(result);
      })
      .catch((caught: unknown) => {
        if (caught instanceof DOMException && caught.name === 'AbortError') return;
        setData(null);
        setError(
          caught instanceof ApiError ? caught.message : 'Die Rechnungen sind nicht erreichbar.',
        );
      });
    return () => controller.abort();
  }, [path]);

  const filtered = payment !== 'all';
  const empty = data?.items.length === 0;
  const summary = data ? listSummary(data) : null;
  const create = action ? <QuickActionButton action={action} primary /> : null;

  return (
    <section className="panel stack">
      <div className="panel-head">
        <h2>Rechnungen</h2>
        {empty && !filtered ? null : create}
      </div>
      {hint ? <p className="muted">{hint}</p> : null}
      {empty && !filtered ? null : (
        <div className="toolbar compact">
          <label className="field">
            Zahlung
            <select value={payment} onChange={(event) => update({ payment: event.target.value })}>
              <option value="all">Alle</option>
              {[...PAYMENT_STATUSES, ...CANCELLATION_STATUSES].map((item) => (
                <option key={item.key} value={item.key}>
                  {capitalize(item.label)}
                </option>
              ))}
            </select>
          </label>
          {empty ? null : (
            <CardSort options={[BY_DATE, BY_NUMBER, BY_AMOUNT]} sort={sort} onSort={setSort} />
          )}
        </div>
      )}
      {error ? <p className="banner error">{error}</p> : null}
      {!data && !error ? <ListLoading>Rechnungen werden geladen …</ListLoading> : null}
      {empty && filtered ? (
        <EmptyState
          title="Keine Rechnungen in dieser Auswahl"
          actions={
            <button type="button" className="button ghost" onClick={() => update({ payment: '' })}>
              Filter zurücksetzen
            </button>
          }
        >
          Für diesen Patienten gibt es keine Rechnungen mit diesem Zahlungsstatus.
        </EmptyState>
      ) : null}
      {empty && !filtered ? (
        <EmptyState title="Noch keine Rechnungen" actions={create}>
          Hier erscheinen die Rechnungen dieses Patienten mit Betrag, Fälligkeit und Zahlungsstatus.
        </EmptyState>
      ) : null}
      {data && summary && data.items.length > 0 ? (
        <>
          <p className="list-summary" role="status">
            <span>{summary.count}</span>
            <span>
              Summe <strong>{summary.sum}</strong>
              {summary.note ? <span className="muted"> ({summary.note})</span> : null}
            </span>
          </p>
          <div className="table-wrap cards">
            <table className="data dense cards list">
              <thead>
                <tr>
                  <SortHeader className="nowrap" option={BY_NUMBER} sort={sort} onSort={setSort} />
                  <SortHeader className="nowrap" option={BY_DATE} sort={sort} onSort={setSort} />
                  <th className="nowrap">Fällig</th>
                  <th>Titel</th>
                  <SortHeader className="num" option={BY_AMOUNT} sort={sort} onSort={setSort} />
                  <th>Zahlung</th>
                  <th className="actions">Aktionen</th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((item) => {
                  const overdue =
                    !item.cancellationStatus && item.paymentStatus === 'open' && item.dueOn < today;
                  return (
                    <LinkRow
                      key={item.id}
                      to={`/rechnungen/${item.id}`}
                      className={overdue ? 'is-overdue' : undefined}
                    >
                      <td
                        className={
                          item.number.length > 16 ? 'card-title wrap-long' : 'card-title nowrap'
                        }
                      >
                        <Link className="row-link" to={`/rechnungen/${item.id}`}>
                          {item.number}
                        </Link>
                      </td>
                      <td className="nowrap" data-label="Datum">
                        {formatGermanDate(item.issuedOn)}
                      </td>
                      <td className="nowrap" data-label="Fällig">
                        {item.cancellationStatus === 'cancellation'
                          ? '—'
                          : formatGermanDate(item.dueOn)}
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
                      <td className="actions row-control" data-label="Aktionen">
                        <div className="row-actions">
                          <a
                            className="row-link"
                            href={`/api/invoices/${item.id}/pdf`}
                            aria-label={`PDF der Rechnung ${item.number}`}
                          >
                            PDF
                          </a>
                        </div>
                      </td>
                    </LinkRow>
                  );
                })}
              </tbody>
            </table>
          </div>
          <Pager page={page} total={data.total} pageSize={data.pageSize} onPage={setPage} />
        </>
      ) : null}
    </section>
  );
}
