import { useEffect, useState } from 'react';
import {
  SESSION_SORT,
  canIssueInvoices,
  type SessionListResponse,
  type SessionSortKey,
} from '@hp/shared';
import { Link, useLocation } from 'react-router';
import { ApiError, api } from '../api';
import { EmptyState } from '../components/empty-state';
import { useAuth } from '../auth/auth-context';
import { CardSort, LinkRow, ListLoading, Pager, SortHeader } from '../components/list-controls';
import {
  countLabel,
  fallbackPage,
  readChoice,
  readId,
  withSort,
  type SortOption,
} from '../components/list-state';
import { useDateParam, useListParams } from '../components/use-list-params';
import { isOrderedRange } from '../date-filter';
import { formatGermanDate } from '../patients/format';
import { PatientFilter, type PatientChoice } from './PatientFilter';
import { CreateInvoiceAction, SessionBillingCell, SessionExcerpt } from './SessionListParts';
import { formatSessionTiming, newInvoicePath } from './format';
import { OriginProvider } from '../components/origin';
import { ListTable, OpenAction, PageHead, Panel, RowActions } from '../components/page-layout';

type BillingFilter = 'unbilled' | 'billed' | 'all';

const titles: Record<BillingFilter, string> = {
  unbilled: 'Nicht abgerechnete Sitzungen',
  billed: 'Abgerechnete Sitzungen',
  all: 'Sitzungen',
};

const BILLING: readonly BillingFilter[] = ['unbilled', 'billed', 'all'];
const DEFAULTS = { billing: 'unbilled' };
const BY_DATE: SortOption<SessionSortKey> = { key: 'date', label: 'Datum', first: 'desc' };
const BY_PATIENT: SortOption<SessionSortKey> = { key: 'patient', label: 'Patient', first: 'asc' };

export function SessionListPage() {
  const { params, update, page, setPage, sort, setSort } = useListParams(SESSION_SORT, DEFAULTS);
  const fromField = useDateParam(params, 'from', update);
  const toField = useDateParam(params, 'to', update);
  const from = fromField.value;
  const to = toField.value;
  const billing = readChoice(params, 'billing', BILLING, 'unbilled');
  const patientId = readId(params, 'patientId');
  const [known, setKnown] = useState<PatientChoice | null>(null);
  const patient: PatientChoice | null =
    patientId === null ? null : { id: patientId, name: known?.id === patientId ? known.name : '…' };
  const [data, setData] = useState<SessionListResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [reloadKey, setReloadKey] = useState(0);
  const [selected, setSelected] = useState<number[]>([]);
  const { user } = useAuth();
  const location = useLocation();
  const canIssue = user ? canIssueInvoices(user.role) : false;

  const request = withSort(new URLSearchParams({ billing, page: String(page) }), sort);
  if (from) request.set('from', from);
  if (to) request.set('to', to);
  if (patientId !== null) request.set('patientId', String(patientId));
  const path = `/api/sessions?${request}`;
  const ordered = isOrderedRange(from, to);

  useEffect(() => {
    if (!ordered) {
      setData(null);
      setError('Der Zeitraum ist ungültig.');
      setLoading(false);
      return;
    }
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    api<SessionListResponse>(path, { signal: controller.signal })
      .then((result) => {
        if (patientId !== null) {
          setKnown({ id: patientId, name: result.patientName ?? 'Unbekannter Patient' });
        }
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
          caught instanceof ApiError
            ? caught.message
            : 'Die Sitzungsübersicht ist nicht erreichbar.',
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [path, ordered, patientId, reloadKey]);

  const total = data?.total ?? 0;
  const pageSize = data?.pageSize ?? 30;
  const mixed = mixedPatients(data?.items ?? [], selected);

  const filtered = Boolean(from || to) || patientId !== null || billing !== 'unbilled';

  function resetFilters() {
    fromField.reset();
    toField.reset();
    update({ from: '', to: '', patientId: '', billing: '' });
  }

  return (
    <section className="page">
      <PageHead
        title={titles[billing]}
        subtitle={data ? countLabel(total, 'Sitzung', 'Sitzungen') : null}
        actions={
          canIssue ? (
            <OriginProvider
              origin={{
                kind: 'list',
                path: `${location.pathname}${location.search}`,
                label: 'Sitzungen',
              }}
            >
              <CreateInvoiceAction href={invoiceHref(data?.items ?? [], selected)} hint={!mixed} />
            </OriginProvider>
          ) : null
        }
      />
      {mixed ? <p className="banner note">Bitte nur Sitzungen eines Patienten auswählen.</p> : null}
      <div className="toolbar">
        <label className="field">
          Von
          <input
            type="date"
            name="from"
            aria-label="Zeitraum von"
            value={fromField.input}
            onChange={(event) => fromField.change(event.target.value)}
          />
        </label>
        <label className="field">
          Bis
          <input
            type="date"
            name="to"
            aria-label="Zeitraum bis"
            value={toField.input}
            onChange={(event) => toField.change(event.target.value)}
          />
        </label>
        <PatientFilter
          selected={patient}
          onSelect={(next) => {
            setKnown(next);
            update({ patientId: next ? String(next.id) : '' });
          }}
        />
        <label className="field">
          Status
          <select
            name="billing"
            aria-label="Abrechnungsstatus"
            value={billing}
            onChange={(event) => update({ billing: event.target.value })}
          >
            <option value="unbilled">nicht abgerechnet</option>
            <option value="billed">abgerechnet</option>
            <option value="all">alle</option>
          </select>
        </label>
        <CardSort options={[BY_DATE, BY_PATIENT]} sort={sort} onSort={setSort} />
      </div>
      {error ? <p className="banner error">{error}</p> : null}
      <Panel title="Sitzungsliste">
        {loading && !data ? <ListLoading>Liste wird geladen …</ListLoading> : null}
        {!error && data?.items.length === 0 ? (
          filtered ? (
            <EmptyState
              title="Keine Sitzungen in dieser Auswahl"
              actions={
                <button type="button" className="button ghost" onClick={resetFilters}>
                  Filter zurücksetzen
                </button>
              }
            >
              Zu den gewählten Filtern gibt es keine Sitzungen.
            </EmptyState>
          ) : (
            <EmptyState
              title="Keine offenen Sitzungen"
              actions={
                <button
                  type="button"
                  className="button ghost"
                  onClick={() => update({ billing: 'all' })}
                >
                  Alle Sitzungen anzeigen
                </button>
              }
            >
              Alle Sitzungen sind abgerechnet. Neue Sitzungen werden in der Patientenakte angelegt.
            </EmptyState>
          )
        ) : null}
        {!data || data.items.length === 0 ? null : (
          <ListTable
            className="session-list"
            columns={[
              canIssue ? 'Auswahl' : null,
              <SortHeader key="date" option={BY_DATE} sort={sort} onSort={setSort} />,
              <SortHeader key="patient" option={BY_PATIENT} sort={sort} onSort={setSort} />,
              'Zeit',
              'Inhalt',
              'Abrechnung',
            ]}
          >
            {(data?.items ?? []).map((session) => (
              <LinkRow
                key={session.id}
                to={`/patienten/${session.patientId}/sitzungen/${session.id}`}
              >
                {canIssue ? (
                  <td className="card-select row-control" data-label="Auswahl">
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
                <td className="card-title nowrap">
                  <Link
                    className="row-link"
                    to={`/patienten/${session.patientId}/sitzungen/${session.id}`}
                  >
                    {formatGermanDate(session.date)}
                  </Link>
                </td>
                <td className="session-patient" data-label="Patient">
                  <Link className="row-link" to={`/patienten/${session.patientId}`}>
                    {session.patientName}
                  </Link>
                </td>
                <td className="nowrap" data-label="Zeit">
                  {formatSessionTiming(session)}
                </td>
                <SessionExcerpt text={session.excerpt} />
                <td className="row-control" data-label="Abrechnung">
                  <SessionBillingCell
                    session={session}
                    onChanged={() => setReloadKey((value) => value + 1)}
                    onError={setError}
                  />
                </td>
                <RowActions>
                  <OpenAction
                    name={`Sitzung vom ${formatGermanDate(session.date)}`}
                    to={`/patienten/${session.patientId}/sitzungen/${session.id}`}
                  />
                </RowActions>
              </LinkRow>
            ))}
          </ListTable>
        )}
        <Pager page={page} total={total} pageSize={pageSize} onPage={setPage} />
      </Panel>
    </section>
  );
}

function mixedPatients(items: SessionListResponse['items'], selected: number[]): boolean {
  const patients = new Set(
    items
      .filter((item) => item.billingStatus === 'unbilled' && selected.includes(item.id))
      .map((item) => item.patientId),
  );
  return patients.size > 1;
}

function invoiceHref(items: SessionListResponse['items'], selected: number[]): string | null {
  const chosen = items.filter(
    (item) => item.billingStatus === 'unbilled' && selected.includes(item.id),
  );
  const patients = new Set(chosen.map((item) => item.patientId));
  const [first] = chosen;
  if (!first || patients.size !== 1) return null;
  return newInvoicePath(
    first.patientId,
    chosen.map((item) => item.id),
  );
}
