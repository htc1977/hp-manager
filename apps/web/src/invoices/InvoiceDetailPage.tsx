import { useEffect, useState } from 'react';
import { canIssueInvoices, type InvoiceDetail } from '@hp/shared';
import { Link, useParams } from 'react-router';
import { toast } from 'sonner';
import { ApiError, api } from '../api';
import { useAuth } from '../auth/auth-context';
import { useConfirm } from '../components/confirm-dialog';
import { DangerAction, DangerButton } from '../components/danger-action';
import { formatGermanDate } from '../patients/format';
import { formatMoney, formatQuantity } from './format';
import { InvoiceBadge } from './InvoiceBadge';
import { InvoiceCancelDialog } from './InvoiceCancelDialog';
import { InvoiceLineText } from './InvoiceLineText';
import { cancellationBadge, deliveryText, paymentBadge, reminderBadge } from './invoice-status';
import { PageHead, RecordPanel } from '../components/page-layout';
import { useRecordTrail } from '../patients/record-trail';
import { OriginLink, OriginProvider } from '../components/origin';

export function InvoiceDetailPage() {
  const { id } = useParams();
  const { user } = useAuth();
  const confirm = useConfirm();
  const [invoice, setInvoice] = useState<InvoiceDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const canIssue = user ? canIssueInvoices(user.role) : false;
  const cancellation = invoice?.cancellationStatus ?? null;
  const reminded = invoice ? reminderBadge(invoice) : null;

  useEffect(() => {
    const controller = new AbortController();
    setError(null);
    setCancelling(false);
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
      toast.success(
        cancellation === 'cancellation'
          ? 'Stornorechnung gesendet.'
          : invoice?.lastSentAt
            ? 'Rechnung erneut gesendet.'
            : 'Rechnung gesendet.',
      );
    } catch (caught: unknown) {
      setError(caught instanceof ApiError ? caught.message : 'Die Rechnung wurde nicht gesendet.');
    } finally {
      setPending(false);
    }
  }

  async function markPaid() {
    const accepted = await confirm({
      title: 'Als bezahlt markieren?',
      description: `Die Rechnung ${invoice?.number} gilt danach als bezahlt und zählt nicht mehr als offen.`,
      confirmLabel: 'Als bezahlt markieren',
    });
    if (accepted) await setPayment('paid');
  }

  async function setPayment(status: 'paid' | 'open') {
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

  function onCancelled(created: InvoiceDetail, sent: boolean) {
    setCancelling(false);
    setError(null);
    // Der Hinweis auf die Stornierung steht am Seitenanfang.
    document.querySelector('.page-head')?.scrollIntoView();
    setInvoice((current) =>
      current
        ? {
            ...current,
            cancellationStatus: 'cancelled',
            cancellationLink: {
              id: created.id,
              number: created.number,
              issuedOn: created.issuedOn,
            },
            cancellationReason: created.cancellationReason,
            lines: current.lines.map((line) => ({
              ...line,
              sessionNoteId: null,
              cancelledSessionNoteId: line.sessionNoteId,
            })),
          }
        : current,
    );
    toast.success(
      `Rechnung storniert. Stornorechnung ${created.number} ${sent ? 'erstellt und gesendet' : 'erstellt'}.`,
    );
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(downloadUrl);
      toast.success('Link kopiert.');
    } catch {
      setError('Der Link konnte nicht kopiert werden.');
    }
  }

  const trail = useRecordTrail({
    patientId: invoice?.patientId ?? null,
    patientName: invoice?.patientName,
    tab: 'rechnungen',
    list: { label: 'Rechnungen', to: '/rechnungen' },
    loading: !invoice && !error,
  });

  return (
    <OriginProvider origin={trail.origin}>
      <section className="page">
        <PageHead
          title={invoice ? invoice.number : 'Rechnung'}
          back={trail.back}
          crumbs={trail.crumbs}
          subtitle={invoice?.title}
        />
        {error ? <p className="banner error">{error}</p> : null}
        {!invoice && !error ? <p>Rechnung wird geladen …</p> : null}
        {invoice ? (
          <div className="sections">
            {cancellation && invoice.cancellationLink ? (
              <p className="banner note">
                {cancellation === 'cancelled' ? (
                  <>
                    Diese Rechnung ist <strong>storniert</strong>. Stornorechnung:{' '}
                    <OriginLink to={`/rechnungen/${invoice.cancellationLink.id}`}>
                      {invoice.cancellationLink.number}
                    </OriginLink>{' '}
                    vom {formatGermanDate(invoice.cancellationLink.issuedOn)}.
                  </>
                ) : (
                  <>
                    <strong>Stornorechnung</strong>: Storno zu Rechnung{' '}
                    <OriginLink to={`/rechnungen/${invoice.cancellationLink.id}`}>
                      {invoice.cancellationLink.number}
                    </OriginLink>{' '}
                    vom {formatGermanDate(invoice.cancellationLink.issuedOn)}.
                  </>
                )}
                {invoice.cancellationReason ? (
                  <>
                    <br />
                    Grund: {invoice.cancellationReason}
                  </>
                ) : null}
              </p>
            ) : null}
            <RecordPanel
              title="Rechnungsdaten"
              actions={
                <a className="button" href={`/api/invoices/${invoice.id}/pdf`}>
                  PDF
                </a>
              }
            >
              <dl className="facts columns">
                <div>
                  <dt>Patient</dt>
                  <dd>
                    <Link to={trail.patientPath}>{invoice.patientName}</Link>
                  </dd>
                </div>
                <div>
                  <dt>Datum</dt>
                  <dd>{formatGermanDate(invoice.issuedOn)}</dd>
                </div>
                {cancellation ? (
                  <div>
                    <dt>Status</dt>
                    <dd>
                      <InvoiceBadge badge={cancellationBadge(cancellation)} />
                    </dd>
                  </div>
                ) : null}
                {cancellation !== 'cancellation' ? (
                  <>
                    <div>
                      <dt>Fällig</dt>
                      <dd>{formatGermanDate(invoice.dueOn)}</dd>
                    </div>
                    <div>
                      <dt>{cancellation === 'cancelled' ? 'Zahlung (bei Storno)' : 'Zahlung'}</dt>
                      <dd>
                        <InvoiceBadge badge={paymentBadge(invoice.paymentStatus)} />
                        {invoice.paidOn ? ` am ${formatGermanDate(invoice.paidOn)}` : ''}
                      </dd>
                    </div>
                    <div>
                      <dt>Zahlungserinnerung</dt>
                      <dd>{reminded ? <InvoiceBadge badge={reminded} /> : '— (entfällt)'}</dd>
                    </div>
                  </>
                ) : null}
                <div>
                  <dt>Versand</dt>
                  <dd>{deliveryText(invoice.lastSentAt)}</dd>
                </div>
                <div>
                  <dt>Praxis</dt>
                  <dd>
                    {invoice.parties.practice.name}, {invoice.parties.practice.street},{' '}
                    {invoice.parties.practice.postalCode} {invoice.parties.practice.city}
                  </dd>
                </div>
              </dl>
            </RecordPanel>
            <section className="panel stack">
              <h2>Positionen</h2>
              <div className="table-wrap invoice-lines">
                <table className="data">
                  <thead>
                    <tr>
                      <th>Text</th>
                      <th className="num">Menge</th>
                      <th className="num">Einzelpreis</th>
                      <th className="num">USt.</th>
                      <th className="num">Netto</th>
                    </tr>
                  </thead>
                  <tbody>
                    {invoice.lines.map((line) => (
                      <tr key={line.id}>
                        <InvoiceLineText text={line.text} markdown={line.textMarkdown} />
                        <td className="num">
                          {formatQuantity(line.quantity, line.unit)} {line.unit}
                        </td>
                        <td className="num">{formatMoney(line.unitPrice)}</td>
                        <td className="num">{line.vat ? '19 %' : '0 %'}</td>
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
              {invoice.taxNote ? <p>{invoice.taxNote}</p> : null}
            </section>
            <section className="panel stack">
              <h2>Versand und Aktionen</h2>
              <p className="invoice-link">
                Download für den Patienten: <a href={downloadUrl}>{downloadUrl}</a>
              </p>
              <div className="form-actions">
                <button type="button" className="button ghost" onClick={() => void copyLink()}>
                  Link kopieren
                </button>
                {canIssue && cancellation !== 'cancelled' ? (
                  <button
                    type="button"
                    className="button ghost"
                    disabled={pending}
                    onClick={() => void resend()}
                  >
                    {cancellation === 'cancellation'
                      ? 'Stornorechnung senden'
                      : invoice.lastSentAt
                        ? 'Rechnung erneut senden'
                        : 'Rechnung senden'}
                  </button>
                ) : null}
              </div>
              {canIssue && !cancellation ? (
                <div className="form-actions">
                  {invoice.paymentStatus === 'open' ? (
                    <button
                      type="button"
                      className="button"
                      disabled={pending}
                      onClick={() => void markPaid()}
                    >
                      Als bezahlt markieren
                    </button>
                  ) : (
                    <DangerAction
                      label="Zahlung zurücksetzen"
                      disabled={pending}
                      confirm={{
                        title: 'Zahlung zurücksetzen?',
                        description: `Die Rechnung ${invoice.number} gilt danach wieder als offen und das Zahlungsdatum wird gelöscht.`,
                        confirmLabel: 'Zurücksetzen',
                      }}
                      onConfirm={() => setPayment('open')}
                    />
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
                  <DangerButton
                    label="Stornieren"
                    disabled={pending}
                    onClick={() => setCancelling(true)}
                  />
                </div>
              ) : null}
            </section>
            {cancelling ? (
              <InvoiceCancelDialog
                invoice={invoice}
                onClose={() => setCancelling(false)}
                onCancelled={onCancelled}
              />
            ) : null}
          </div>
        ) : null}
      </section>
    </OriginProvider>
  );
}
