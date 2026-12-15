import { useEffect, useState } from 'react';
import { canIssueInvoices, reminderStatusLabel, type InvoiceDetail } from '@hp/shared';
import { Link, useParams } from 'react-router';
import { toast } from 'sonner';
import { ApiError, api } from '../api';
import { useAuth } from '../auth/auth-context';
import { formatGermanDate } from '../patients/format';
import { formatMoney } from './format';

export function InvoiceDetailPage() {
  const { id } = useParams();
  const { user } = useAuth();
  const [invoice, setInvoice] = useState<InvoiceDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const canIssue = user ? canIssueInvoices(user.role) : false;

  useEffect(() => {
    const controller = new AbortController();
    api<InvoiceDetail>(`/api/invoices/${id}`, { signal: controller.signal })
      .then(setInvoice)
      .catch((caught: unknown) => {
        if (caught instanceof DOMException && caught.name === 'AbortError') return;
        setError(
          caught instanceof ApiError ? caught.message : 'Die Rechnung ist nicht erreichbar.',
        );
      });
    return () => controller.abort();
  }, [id]);

  async function remind() {
    setPending(true);
    setError(null);
    try {
      const next = await api<InvoiceDetail>(`/api/invoices/${id}/reminder`, { method: 'POST' });
      setInvoice(next);
      toast.success('Zahlungserinnerung gesendet.');
    } catch (caught: unknown) {
      setError(
        caught instanceof ApiError ? caught.message : 'Die Erinnerung wurde nicht gesendet.',
      );
    } finally {
      setPending(false);
    }
  }

  async function markDone() {
    setPending(true);
    setError(null);
    try {
      const next = await api<InvoiceDetail>(`/api/invoices/${id}/reminder`, {
        method: 'PATCH',
        body: JSON.stringify({ status: 'done' }),
      });
      setInvoice(next);
      toast.success('Zahlungserinnerung erledigt.');
    } catch (caught: unknown) {
      setError(caught instanceof ApiError ? caught.message : 'Der Status wurde nicht gespeichert.');
    } finally {
      setPending(false);
    }
  }

  return (
    <section className="page">
      <header className="page-head">
        <div>
          <p className="crumb">
            <Link to="/rechnungen">Rechnungen</Link>
          </p>
          <h1>{invoice ? invoice.number : 'Rechnung'}</h1>
          {invoice ? <p className="muted">{invoice.title}</p> : null}
        </div>
        {invoice ? (
          <a className="button" href={`/api/invoices/${invoice.id}/pdf`}>
            PDF
          </a>
        ) : null}
      </header>
      {error ? <p className="banner error">{error}</p> : null}
      {!invoice && !error ? <p>Rechnung wird geladen …</p> : null}
      {invoice ? (
        <>
          <dl className="facts">
            <div>
              <dt>Praxis</dt>
              <dd>
                {invoice.parties.practice.name}, {invoice.parties.practice.street},{' '}
                {invoice.parties.practice.postalCode} {invoice.parties.practice.city}
              </dd>
            </div>
            <div>
              <dt>Patient</dt>
              <dd>
                <Link to={`/patienten/${invoice.patientId}`}>{invoice.patientName}</Link>
              </dd>
            </div>
            <div>
              <dt>Datum</dt>
              <dd>{formatGermanDate(invoice.issuedOn)}</dd>
            </div>
            <div>
              <dt>Fällig</dt>
              <dd>{formatGermanDate(invoice.dueOn)}</dd>
            </div>
            <div>
              <dt>Zahlungserinnerung</dt>
              <dd>{reminderStatusLabel(invoice.reminderStatus)}</dd>
            </div>
          </dl>
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr>
                  <th>Text</th>
                  <th>Menge</th>
                  <th>Einzelpreis</th>
                  <th>USt.</th>
                  <th>Netto</th>
                </tr>
              </thead>
              <tbody>
                {invoice.lines.map((line) => (
                  <tr key={line.id}>
                    <td className="pre">{line.text}</td>
                    <td>
                      {line.quantity} {line.unit}
                    </td>
                    <td>{formatMoney(line.unitPrice)}</td>
                    <td>{line.vat ? '19 %' : '0 %'}</td>
                    <td>{formatMoney(line.lineNet)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <dl className="facts">
            {invoice.totals.exemptNet !== '0.00' ? (
              <div>
                <dt>Netto steuerfrei</dt>
                <dd>{formatMoney(invoice.totals.exemptNet)}</dd>
              </div>
            ) : null}
            {invoice.totals.taxableNet !== '0.00' ? (
              <>
                <div>
                  <dt>Netto 19 %</dt>
                  <dd>{formatMoney(invoice.totals.taxableNet)}</dd>
                </div>
                <div>
                  <dt>Umsatzsteuer 19 %</dt>
                  <dd>{formatMoney(invoice.totals.vatAmount)}</dd>
                </div>
              </>
            ) : null}
            <div>
              <dt>Gesamtbetrag</dt>
              <dd>{formatMoney(invoice.totals.grossAmount)}</dd>
            </div>
          </dl>
          {invoice.taxNote ? <p>{invoice.taxNote}</p> : null}
          <p>
            Download für den Patienten:{' '}
            <Link to={invoice.downloadPath}>{invoice.downloadPath}</Link>
          </p>
          {canIssue && invoice.reminderStatus !== 'done' ? (
            <p className="toolbar">
              <button type="button" className="button" disabled={pending} onClick={remind}>
                Zahlungserinnerung senden
              </button>
              <button type="button" className="button ghost" disabled={pending} onClick={markDone}>
                Als erledigt markieren
              </button>
            </p>
          ) : null}
        </>
      ) : null}
    </section>
  );
}
