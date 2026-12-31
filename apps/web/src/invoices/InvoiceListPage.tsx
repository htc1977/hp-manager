import { useEffect, useState } from 'react';
import {
  CANCELLATION_STATUSES,
  INVOICE_SORT,
  type InvoiceSortKey,
  PAYMENT_STATUSES,
  REMINDER_STATUSES,
  canIssueInvoices,
  isInvoiceStatusFilter,
  todayInBerlin,
  type InvoiceListResponse,
  type InvoiceStatusFilter,
  type ReminderStatus,
} from '@hp/shared';
import { Link } from 'react-router';
import { FileText } from 'lucide-react';
import { ApiError, api } from '../api';
import { EmptyState } from '../components/empty-state';
import { useAuth } from '../auth/auth-context';
import { CardSort, LinkRow, ListLoading, Pager, SortHeader } from '../components/list-controls';
import { fallbackPage, readChoice, withSort, type SortOption } from '../components/list-state';
import { useDateParam, useListParams, useParamInput } from '../components/use-list-params';
import { isOrderedRange } from '../date-filter';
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
import { IconLink } from '../components/icon-action';
import { CreateAction, ListTable, PageHead, Panel, RowActions } from '../components/page-layout';

const DEFAULTS = { payment: 'all', reminder: 'all' };
const REMINDERS: readonly (ReminderStatus | 'all')[] = [
  'all',
  ...REMINDER_STATUSES.map((item) => item.key),
];
const BY_NUMBER: SortOption<InvoiceSortKey> = { key: 'number', label: 'Nummer', first: 'desc' };
const BY_DATE: SortOption<InvoiceSortKey> = { key: 'date', label: 'Datum', first: 'desc' };
const BY_AMOUNT: SortOption<InvoiceSortKey> = { key: 'amount', label: 'Betrag', first: 'desc' };

export function InvoiceListPage() {
  const { user } = useAuth();
  const { params, update, page, setPage, sort, setSort } = useListParams(INVOICE_SORT, DEFAULTS);
  const patientId = params.get('patientId') ?? '';
  const q = params.get('q') ?? '';
  const search = useParamInput(q, (next) => update({ q: next }));
  const requested = params.get('payment');
  const payment: InvoiceStatusFilter | 'all' = isInvoiceStatusFilter(requested) ? requested : 'all';
  const reminder = readChoice(params, 'reminder', REMINDERS, 'all');
  const fromField = useDateParam(params, 'from', update);
  const toField = useDateParam(params, 'to', update);
  const from = fromField.value;
  const to = toField.value;
  const [data, setData] = useState<InvoiceListResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const canIssue = user ? canIssueInvoices(user.role) : false;
  const today = todayInBerlin();

  const query = withSort(new URLSearchParams({ page: String(page) }), sort);
  if (patientId) query.set('patientId', patientId);
  if (q.trim()) query.set('q', q.trim());
  if (payment !== 'all') query.set('payment', payment);
  if (reminder !== 'all') query.set('reminder', reminder);
  if (from) query.set('from', from);
  if (to) query.set('to', to);
  const path = `/api/invoices?${query}`;
  const ordered = isOrderedRange(from, to);

  useEffect(() => {
    if (!ordered) {
      setData(null);
      setError('Der Zeitraum ist ungültig.');
      return;
    }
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
  }, [path, ordered]);

  const filtered = hasActiveFilters({ patientId, q: search.input, payment, reminder, from, to });
  const summary = data ? listSummary(data) : null;

  function resetFilters() {
    search.reset();
    fromField.reset();
    toField.reset();
    update({ patientId: '', q: '', payment: '', reminder: '', from: '', to: '' });
  }

  return (
    <section className="page">
      <PageHead
        title="Rechnungen"
        subtitle="Ausstellung, Zahlung und Zahlungserinnerung."
        actions={canIssue ? <CreateAction kind="invoice" to="/rechnungen/neu" /> : null}
      />
      <div className="toolbar compact">
        <label className="field toolbar-search">
          Suche
          <input
            type="search"
            placeholder="Nummer oder Patient"
            value={search.input}
            onChange={(event) => search.change(event.target.value)}
          />
        </label>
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
        <label className="field">
          Erinnerung
          <select value={reminder} onChange={(event) => update({ reminder: event.target.value })}>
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
            value={fromField.input}
            onChange={(event) => fromField.change(event.target.value)}
          />
        </label>
        <label className="field">
          Bis
          <input
            type="date"
            value={toField.input}
            onChange={(event) => toField.change(event.target.value)}
          />
        </label>
        <CardSort options={[BY_DATE, BY_NUMBER, BY_AMOUNT]} sort={sort} onSort={setSort} />
        {filtered && data?.items.length !== 0 ? (
          <button type="button" className="button ghost" onClick={resetFilters}>
            Filter zurücksetzen
          </button>
        ) : null}
      </div>
      {error ? <p className="banner error">{error}</p> : null}
      <Panel title="Rechnungsliste">
        {!data && !error ? <ListLoading>Rechnungen werden geladen …</ListLoading> : null}
        {!error && data && data.items.length === 0 ? (
          filtered ? (
            <EmptyState
              title="Keine Rechnungen in dieser Auswahl"
              actions={
                <button type="button" className="button ghost" onClick={resetFilters}>
                  Filter zurücksetzen
                </button>
              }
            >
              Zu den gewählten Filtern gibt es keine Rechnungen.
            </EmptyState>
          ) : (
            <EmptyState title="Noch keine Rechnungen">
              Hier erscheinen ausgestellte Rechnungen mit Betrag, Fälligkeit und Zahlungsstatus.
            </EmptyState>
          )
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
            <ListTable
              className="dense"
              columns={[
                <SortHeader
                  key="number"
                  className="nowrap"
                  option={BY_NUMBER}
                  sort={sort}
                  onSort={setSort}
                />,
                <SortHeader
                  key="date"
                  className="nowrap"
                  option={BY_DATE}
                  sort={sort}
                  onSort={setSort}
                />,
                'Fällig',
                'Patient',
                'Titel',
                <SortHeader
                  key="amount"
                  className="num"
                  option={BY_AMOUNT}
                  sort={sort}
                  onSort={setSort}
                />,
                'Zahlung',
                'Erinnerung',
              ]}
            >
              {data.items.map((item) => {
                const overdue =
                  !item.cancellationStatus && item.paymentStatus === 'open' && item.dueOn < today;
                const reminded = reminderBadge(item);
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
                    <td className="truncate" data-label="Patient" title={item.patientName}>
                      <Link className="row-link" to={`/patienten/${item.patientId}`}>
                        {item.patientName}
                      </Link>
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
                    <RowActions>
                      <IconLink
                        href={`/api/invoices/${item.id}/pdf`}
                        label={`PDF der Rechnung ${item.number}`}
                      >
                        <FileText aria-hidden className="size-4" />
                      </IconLink>
                    </RowActions>
                  </LinkRow>
                );
              })}
            </ListTable>
          </div>
        ) : null}
        {data ? (
          <Pager page={page} total={data.total} pageSize={data.pageSize} onPage={setPage} />
        ) : null}
      </Panel>
    </section>
  );
}
