import { useEffect, useState } from 'react';
import {
  canIssueInvoices,
  paymentStatusLabel,
  reminderStatusLabel,
  type InvoiceDetail,
} from '@hp/shared';
import { Link, useParams } from 'react-router';
import { toast } from 'sonner';
import { ApiError, api } from '../api';
import { useAuth } from '../auth/auth-context';
import { BackButton } from '../components/back-button';
import { useConfirm } from '../components/confirm-dialog';
import { formatGermanDate } from '../patients/format';
import { formatMoney, formatQuantity } from './format';

export function InvoiceDetailPage() {
  const { id } = useParams();
  const { user } = useAuth();
  const confirm = useConfirm();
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

  const downloadUrl = invoice
    ? invoice.downloadUrl.startsWith('http')
      ? invoice.downloadUrl
      : `${window.location.origin}${invoice.downloadPath}`
    : '';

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

  async function resend() {
    setPending(true);
    setError(null);
    try {
      const next = await api<InvoiceDetail>(`/api/invoices/${id}/resend`, { method: 'POST' });
      setInvoice(next);
      toast.success('Rechnung erneut gesendet.');
    } catch (caught: unknown) {
      setError(caught instanceof ApiError ? caught.message : 'Die Rechnung wurde nicht gesendet.');
    } finally {
      setPending(false);
    }
  }

  async function setPayment(status: 'paid' | 'open') {
    const accepted = await confirm({
      title: status === 'paid' ? 'Als bezahlt markieren?' : 'Zahlung zurücksetzen?',
      description:
        status === 'paid'
          ? 'Die Rechnung gilt danach als bezahlt und zählt nicht mehr als offen.'
          : 'Die Rechnung gilt danach wieder als offen.',
      confirmLabel: status === 'paid' ? 'Als bezahlt markieren' : 'Zurücksetzen',
    });
    if (!accepted) return;
    setPending(true);
    setError(null);
    try {
      const next = await api<InvoiceDetail>(`/api/invoices/${id}/payment`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      setInvoice(next);
      toast.success(
        status === 'paid' ? 'Rechnung als bezahlt markiert.' : 'Zahlung zurückgesetzt.',
      );
    } catch (caught: unknown) {
      setError(caught instanceof ApiError ? caught.message : 'Der Status wurde nicht gespeichert.');
    } finally {
      setPending(false);
    }
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(downloadUrl);
      toast.success('Link kopiert.');
    } catch {
      setError('Der Link konnte nicht kopiert werden.');
    }
  }

  return (
    <section className="page">
      <header className="page-head">
        <div className="page-title">
          <BackButton fallback="/rechnungen" />
          <div>
            <p className="crumb">
              <Link to="/rechnungen">Rechnungen</Link>
            </p>
            <h1>{invoice ? invoice.number : 'Rechnung'}</h1>
            {invoice ? <p className="muted">{invoice.title}</p> : null}
          </div>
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
              <dt>Zahlung</dt>
              <dd>
                {paymentStatusLabel(invoice.paymentStatus)}
                {invoice.paidOn ? ` am ${formatGermanDate(invoice.paidOn)}` : ''}
              </dd>
            </div>
            <div>
              <dt>Zahlungserinnerung</dt>
              <dd>{reminderStatusLabel(invoice.reminderStatus)}</dd>
            </div>
          </dl>
          <div className="table-wrap invoice-lines">
            <table className="data">
              <thead>
                <tr>
                  <th>Text</th>
                  <th>Menge</th>
                  <th className="num">Einzelpreis</th>
                  <th>USt.</th>
                  <th className="num">Netto</th>
                </tr>
              </thead>
              <tbody>
                {invoice.lines.map((line) => (
                  <tr key={line.id}>
                    <td className="pre">{line.text}</td>
                    <td>
                      {formatQuantity(line.quantity, line.unit)} {line.unit}
                    </td>
                    <td className="num">{formatMoney(line.unitPrice)}</td>
                    <td>{line.vat ? '19 %' : '0 %'}</td>
                    <td className="num">{formatMoney(line.lineNet)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <dl className="invoice-totals">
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
            <div className="is-total">
              <dt>Gesamtbetrag</dt>
              <dd>{formatMoney(invoice.totals.grossAmount)}</dd>
            </div>
          </dl>
          {invoice.taxNote ? <p className="invoice-note">{invoice.taxNote}</p> : null}
          <p className="invoice-link">
            Download für den Patienten: <a href={downloadUrl}>{downloadUrl}</a>
          </p>
          <div className="form-actions">
            <button type="button" className="button ghost" onClick={() => void copyLink()}>
              Link kopieren
            </button>
            {canIssue ? (
              <button
                type="button"
                className="button ghost"
                disabled={pending}
                onClick={() => void resend()}
              >
                Rechnung erneut senden
              </button>
            ) : null}
          </div>
          {canIssue ? (
            <div className="form-actions">
              {invoice.paymentStatus === 'open' ? (
                <button
                  type="button"
                  className="button"
                  disabled={pending}
                  onClick={() => void setPayment('paid')}
                >
                  Als bezahlt markieren
                </button>
              ) : (
                <button
                  type="button"
                  className="button ghost"
                  disabled={pending}
                  onClick={() => void setPayment('open')}
                >
                  Zahlung zurücksetzen
                </button>
              )}
              {invoice.paymentStatus === 'open' && invoice.reminderStatus !== 'done' ? (
                <button
                  type="button"
                  className="button ghost"
                  disabled={pending}
                  onClick={() => void remind()}
                >
                  Zahlungserinnerung senden
                </button>
              ) : null}
            </div>
          ) : null}
        </>
      ) : null}
    </section>
  );
}
