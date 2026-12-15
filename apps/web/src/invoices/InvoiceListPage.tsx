import { useEffect, useState } from 'react';
import { canIssueInvoices, reminderStatusLabel, type InvoiceListResponse } from '@hp/shared';
import { Link, useSearchParams } from 'react-router';
import { ApiError, api } from '../api';
import { useAuth } from '../auth/auth-context';
import { formatGermanDate } from '../patients/format';
import { formatMoney } from './format';

export function InvoiceListPage() {
  const { user } = useAuth();
  const [params] = useSearchParams();
  const patientId = params.get('patientId') ?? '';
  const [page, setPage] = useState(1);
  const [data, setData] = useState<InvoiceListResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const canIssue = user ? canIssueInvoices(user.role) : false;

  useEffect(() => {
    const controller = new AbortController();
    const query = new URLSearchParams({ page: String(page) });
    if (patientId) query.set('patientId', patientId);
    api<InvoiceListResponse>(`/api/invoices?${query}`, { signal: controller.signal })
      .then(setData)
      .catch((caught: unknown) => {
        if (caught instanceof DOMException && caught.name === 'AbortError') return;
        setError(
          caught instanceof ApiError ? caught.message : 'Die Rechnungen sind nicht erreichbar.',
        );
      });
    return () => controller.abort();
  }, [page, patientId]);

  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;

  return (
    <section className="page">
      <header className="page-head">
        <div>
          <h1>Rechnungen</h1>
          <p className="muted">Ausstellung, Download und Zahlungserinnerung.</p>
        </div>
        {canIssue ? (
          <Link className="button" to="/rechnungen/neu">
            Rechnung erstellen
          </Link>
        ) : null}
      </header>
      {error ? <p className="banner error">{error}</p> : null}
      {!data && !error ? <p>Rechnungen werden geladen …</p> : null}
      {data && data.items.length === 0 ? <p className="muted">Noch keine Rechnungen.</p> : null}
      {data && data.items.length > 0 ? (
        <div className="table-wrap">
          <table className="data">
            <thead>
              <tr>
                <th>Nummer</th>
                <th>Datum</th>
                <th>Patient</th>
                <th>Titel</th>
                <th>Betrag</th>
                <th>Erinnerung</th>
              </tr>
            </thead>
            <tbody>
              {data.items.map((item) => (
                <tr key={item.id}>
                  <td>
                    <Link to={`/rechnungen/${item.id}`}>{item.number}</Link>
                  </td>
                  <td>{formatGermanDate(item.issuedOn)}</td>
                  <td>
                    <Link to={`/patienten/${item.patientId}`}>{item.patientName}</Link>
                  </td>
                  <td>{item.title}</td>
                  <td>{formatMoney(item.grossAmount)}</td>
                  <td>{reminderStatusLabel(item.reminderStatus)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
      {data && data.total > data.pageSize ? (
        <p className="toolbar">
          <button
            type="button"
            className="button ghost"
            disabled={page <= 1}
            onClick={() => setPage((current) => current - 1)}
          >
            Zurück
          </button>
          <span>
            Seite {page} von {pages}
          </span>
          <button
            type="button"
            className="button ghost"
            disabled={page >= pages}
            onClick={() => setPage((current) => current + 1)}
          >
            Weiter
          </button>
        </p>
      ) : null}
    </section>
  );
}
