import { useEffect, useRef, useState, type FormEvent } from 'react';
import { INVOICE_CANCELLATION_REASON_MAX, type InvoiceDetail } from '@hp/shared';
import { ApiError, api } from '../api';
import { formatMoney } from './format';

export function InvoiceCancelDialog({
  invoice,
  onClose,
  onCancelled,
}: {
  invoice: InvoiceDetail;
  onClose: () => void;
  onCancelled: (cancellation: InvoiceDetail, sent: boolean) => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [reason, setReason] = useState('');
  const [send, setSend] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const hasSessions = invoice.lines.some((line) => line.sessionNoteId !== null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  function close() {
    if (!pending) onClose();
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (pending) return;
    setPending(true);
    setError(null);
    try {
      const cancellation = await api<InvoiceDetail>(`/api/invoices/${invoice.id}/cancel`, {
        method: 'POST',
        body: JSON.stringify({ reason: reason.trim() || null, send }),
      });
      onCancelled(cancellation, send);
    } catch (caught: unknown) {
      setError(caught instanceof ApiError ? caught.message : 'Die Rechnung wurde nicht storniert.');
      setPending(false);
    }
  }

  return (
    <dialog
      ref={dialogRef}
      className="modal modal-confirm"
      aria-labelledby="cancel-invoice-title"
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
      onClose={onClose}
    >
      <header className="modal-head">
        <h2 id="cancel-invoice-title">Rechnung {invoice.number} stornieren?</h2>
        <button
          type="button"
          className="icon-button"
          aria-label="Schließen"
          disabled={pending}
          onClick={close}
        >
          ×
        </button>
      </header>
      <form className="record-form" onSubmit={onSubmit}>
        <div className="form-grid flat sized">
          <p className="field-full">
            Die Rechnung über {formatMoney(invoice.totals.grossAmount)} wird vollständig storniert.
            Es entsteht eine Stornorechnung mit eigener Nummer. Das lässt sich nicht rückgängig
            machen.
            {hasSessions ? ' Die übernommenen Sitzungen sind danach wieder abrechenbar.' : ''}
          </p>
          {invoice.paymentStatus === 'paid' ? (
            <p className="banner note field-full">
              Diese Rechnung ist bereits bezahlt. Eine Rückzahlung erfolgt außerhalb der Anwendung.
            </p>
          ) : null}
          {error ? (
            <p className="banner error field-full" role="alert">
              {error}
            </p>
          ) : null}
          <label className="field-full">
            Grund (optional)
            <textarea
              rows={3}
              maxLength={INVOICE_CANCELLATION_REASON_MAX}
              value={reason}
              disabled={pending}
              onChange={(event) => setReason(event.target.value)}
            />
          </label>
          <label className="checkline field-full">
            <input
              type="checkbox"
              checked={send}
              disabled={pending}
              onChange={(event) => setSend(event.target.checked)}
            />
            Stornorechnung an den Patienten senden
          </label>
        </div>
        <div className="form-actions">
          <button type="button" className="button ghost" disabled={pending} onClick={close}>
            Abbrechen
          </button>
          <button type="submit" className="button danger" disabled={pending}>
            {pending ? 'Storniert …' : 'Stornieren'}
          </button>
        </div>
      </form>
    </dialog>
  );
}
